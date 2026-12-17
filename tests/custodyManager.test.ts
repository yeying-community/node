import { beforeEach, describe, expect, it } from 'vitest'
import { CustodyManager } from '../src/domain/manager/custody'
import { CustodyKeyRecordDO } from '../src/domain/mapper/entity'
import { SingletonDataSource } from '../src/domain/facade/datasource'

function configureFixture() {
  const rows = new Map<string, CustodyKeyRecordDO>()
  let transactionTail = Promise.resolve()
  let lockCount = 0

  const repository = {
    async findOne(options: { where: { subjectType: string; subjectId: string; walletId: string }; lock?: { mode: string } }) {
      expect(options.lock?.mode).toBe('pessimistic_write')
      lockCount += 1
      const key = `${options.where.subjectType}:${options.where.subjectId}:${options.where.walletId}`
      const row = rows.get(key)
      return row ? Object.assign(new CustodyKeyRecordDO(), row) : null
    },
    async save(row: CustodyKeyRecordDO) {
      const key = `${row.subjectType}:${row.subjectId}:${row.walletId}`
      const saved = Object.assign(new CustodyKeyRecordDO(), row, { uid: row.uid || `uid-${rows.size + 1}` })
      rows.set(key, saved)
      return Object.assign(new CustodyKeyRecordDO(), saved)
    },
    async remove(row: CustodyKeyRecordDO) {
      rows.delete(`${row.subjectType}:${row.subjectId}:${row.walletId}`)
    }
  }
  const dataSource = {
    getRepository: () => repository,
    async transaction<T>(callback: (manager: { getRepository: () => typeof repository }) => Promise<T>) {
      const previous = transactionTail
      let release!: () => void
      transactionTail = new Promise<void>((resolve) => { release = resolve })
      await previous
      try {
        return await callback({ getRepository: () => repository })
      } finally {
        release()
      }
    }
  }
  SingletonDataSource.set(dataSource as never)
  return { manager: new CustodyManager(), repository, rows, getLockCount: () => lockCount }
}

function record(overrides: Partial<CustodyKeyRecordDO> = {}) {
  return Object.assign(new CustodyKeyRecordDO(), {
    subjectType: 'wallet_address',
    subjectId: '0x1111111111111111111111111111111111111111',
    walletId: 'wallet-1',
    accountId: 'account-1',
    address: '0x1111111111111111111111111111111111111111',
    ciphertext: 'encrypted',
    metadataJson: '{}',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    lastVerifiedAt: '2026-09-01T00:00:00.000Z',
    ...overrides
  })
}

describe('CustodyManager versioned records', () => {
  beforeEach(() => SingletonDataSource.set(undefined as never))

  it('creates a new record only when no prior version is supplied', async () => {
    const fixture = configureFixture()
    await expect(fixture.manager.saveKeyRecordAtVersion(record(), 'deleted-version'))
      .rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    const saved = await fixture.manager.saveKeyRecordAtVersion(record())
    expect(saved).toMatchObject({ walletId: 'wallet-1', ciphertext: 'encrypted', uid: 'uid-1' })
    await expect(fixture.manager.saveKeyRecordAtVersion(record(), 'old-version'))
      .rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    expect(fixture.rows.size).toBe(1)
  })

  it('updates only from the current version and advances the version monotonically', async () => {
    const fixture = configureFixture()
    fixture.rows.set('wallet_address:0x1111111111111111111111111111111111111111:wallet-1', record({ uid: 'stable-uid' }))

    const saved = await fixture.manager.saveKeyRecordAtVersion(record({ ciphertext: 'new-ciphertext' }), '2026-09-01T00:00:00.000Z')

    expect(saved.uid).toBe('stable-uid')
    expect(saved.createdAt).toBe('2026-09-01T00:00:00.000Z')
    expect(Date.parse(saved.updatedAt)).toBeGreaterThan(Date.parse('2026-09-01T00:00:00.000Z'))
    expect(saved.ciphertext).toBe('new-ciphertext')
    expect(fixture.getLockCount()).toBe(1)
  })

  it('rejects stale writes and stale deletes without changing the record', async () => {
    const fixture = configureFixture()
    const key = 'wallet_address:0x1111111111111111111111111111111111111111:wallet-1'
    fixture.rows.set(key, record())

    await expect(fixture.manager.saveKeyRecordAtVersion(record())).rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    await expect(fixture.manager.deleteKeyRecordAtVersion(record().subjectId, 'wallet-1'))
      .rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    await expect(fixture.manager.saveKeyRecordAtVersion(record({ ciphertext: 'stale' }), 'old-version'))
      .rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    await expect(fixture.manager.deleteKeyRecordAtVersion('0x1111111111111111111111111111111111111111', 'wallet-1', 'old-version'))
      .rejects.toThrow('CUSTODY_RECORD_CONFLICT')

    expect(fixture.rows.get(key)?.ciphertext).toBe('encrypted')
    expect(fixture.rows.size).toBe(1)
  })

  it('accepts just one writer when both start from the same version even with clock skew', async () => {
    const { manager, rows } = configureFixture()
    const initial = await manager.saveKeyRecordAtVersion(record({ updatedAt: '2099-01-01T00:00:00.000Z' }))
    const writes = await Promise.allSettled(['a', 'b'].map(ciphertext =>
      manager.saveKeyRecordAtVersion(record({ ciphertext }), initial.updatedAt)
    ))
    expect(writes.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect([...rows.values()][0].updatedAt).toBe('2099-01-01T00:00:00.001Z')
  })

  it('converts a concurrent insert collision to a conflict and preserves other database errors', async () => {
    const { manager, repository } = configureFixture()
    repository.save = async () => { throw { driverError: { code: '23505' } } }
    await expect(manager.saveKeyRecordAtVersion(record())).rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    repository.save = async () => { throw new Error('offline') }
    await expect(manager.saveKeyRecordAtVersion(record())).rejects.toThrow('offline')
  })

  it('deletes only with the current version', async () => {
    const fixture = configureFixture()
    const key = 'wallet_address:0x1111111111111111111111111111111111111111:wallet-1'
    fixture.rows.set(key, record())

    await fixture.manager.deleteKeyRecordAtVersion('0x1111111111111111111111111111111111111111', 'wallet-1', '2026-09-01T00:00:00.000Z')

    expect(fixture.rows.size).toBe(0)
    expect(fixture.getLockCount()).toBe(1)
  })
})

it.skipIf(!process.env.TEST_DATABASE_URL)('serializes competing creates and updates in PostgreSQL', async () => {
  const { DataSource } = await import('typeorm')
  const { randomUUID } = await import('node:crypto')
  const { AddCustodyKeyRecords20260710090000 } = await import('../src/migrations/20260710090000-add-custody-key-records')
  const schema = 'custody_test_' + randomUUID().replace(/-/g, '')
  const db = await new DataSource({
    type: 'postgres', url: process.env.TEST_DATABASE_URL, schema, entities: [CustodyKeyRecordDO],
  }).initialize()
  const runner = db.createQueryRunner()
  try {
    await runner.query(`CREATE SCHEMA "${schema}"`)
    await new AddCustodyKeyRecords20260710090000().up(runner)
    SingletonDataSource.set(db)
    const manager = new CustodyManager()
    async function race(expectedUpdatedAt?: string) {
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, (_, i) => manager.saveKeyRecordAtVersion(record({ ciphertext: 'copy-' + i }), expectedUpdatedAt)),
      )
      expect(results.filter(item => item.status === 'fulfilled')).toHaveLength(1)
      for (const item of results) {
        if (item.status === 'rejected') expect(item.reason.message).toBe('CUSTODY_RECORD_CONFLICT')
      }
      const saved = await manager.getKeyRecord(record().subjectId, 'wallet-1')
      expect(saved).toBeTruthy()
      return saved!
    }
    const first = await race()
    const latest = await race(first.updatedAt)
    expect(latest.uid).toBe(first.uid)
    expect(latest.updatedAt).not.toBe(first.updatedAt)
    await expect(manager.deleteKeyRecordAtVersion(first.subjectId, first.walletId, first.updatedAt))
      .rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    await manager.deleteKeyRecordAtVersion(latest.subjectId, latest.walletId, latest.updatedAt)
    await expect(manager.saveKeyRecordAtVersion(record(), latest.updatedAt)).rejects.toThrow('CUSTODY_RECORD_CONFLICT')
    expect(await manager.getKeyRecord(first.subjectId, first.walletId)).toBeNull()
  } finally {
    SingletonDataSource.set(undefined as never)
    await runner.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    await runner.release()
    await db.destroy()
  }
})
