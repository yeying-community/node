import { beforeEach, describe, expect, it } from 'vitest'
import { MpcManager } from '../src/domain/manager/mpc'
import { MpcSignRequestDO } from '../src/domain/mapper/entity'
import { SingletonDataSource } from '../src/domain/facade/datasource'

function configureManagerFixture() {
  const rows = new Map<string, MpcSignRequestDO>()
  let transactionTail = Promise.resolve()
  let saveCount = 0
  let lockCount = 0

  const repository = {
    manager: {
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
    },
    async findOne(options: { where: { id: string }; lock?: { mode: string } }) {
      expect(options.lock?.mode).toBe('pessimistic_write')
      lockCount += 1
      const row = rows.get(options.where.id)
      return row ? Object.assign(new MpcSignRequestDO(), row) : null
    },
    async save(row: MpcSignRequestDO) {
      saveCount += 1
      rows.set(row.id, Object.assign(new MpcSignRequestDO(), row))
      return Object.assign(new MpcSignRequestDO(), row)
    }
  }

  SingletonDataSource.set({ getRepository: () => repository } as never)
  return { manager: new MpcManager(), rows, getSaveCount: () => saveCount, getLockCount: () => lockCount }
}

function pendingRequest(id: string) {
  return Object.assign(new MpcSignRequestDO(), {
    id,
    walletId: 'wallet-1',
    sessionId: 'session-1',
    initiator: '0x1111111111111111111111111111111111111111',
    payloadType: 'message',
    payloadHash: 'hash',
    payloadJson: '{"message":"hello"}',
    chainId: 1,
    status: 'pending',
    approvals: '[]',
    signature: '',
    resultJson: '{}',
    completedAt: '',
    createdAt: '1'
  })
}

describe('MpcManager sign completion', () => {
  beforeEach(() => {
    SingletonDataSource.set(undefined as never)
  })

  it('completes once, allows an identical retry, and rejects a different result', async () => {
    const fixture = configureManagerFixture()
    fixture.rows.set('request-1', pendingRequest('request-1'))

    const completed = await fixture.manager.completeSignRequest('request-1', '0xsignature', '{"signature":"0xsignature"}', '2')
    const replay = await fixture.manager.completeSignRequest('request-1', '0xsignature', '{"signature":"0xsignature"}', '3')

    expect(completed).toMatchObject({ status: 'completed', signature: '0xsignature', completedAt: '2' })
    expect(replay).toMatchObject({ status: 'completed', signature: '0xsignature', completedAt: '2' })
    expect(fixture.getSaveCount()).toBe(1)
    await expect(fixture.manager.completeSignRequest('request-1', '0xother', '{}', '4'))
      .rejects.toThrow('SIGN_REQUEST_ALREADY_COMPLETED')
    expect(fixture.rows.get('request-1')?.signature).toBe('0xsignature')
    expect(fixture.getLockCount()).toBe(3)
  })

  it('serializes concurrent completions so only one signature can win', async () => {
    const fixture = configureManagerFixture()
    fixture.rows.set('request-2', pendingRequest('request-2'))

    const results = await Promise.allSettled([
      fixture.manager.completeSignRequest('request-2', '0xsignature-a', '{"signature":"0xsignature-a"}', '2'),
      fixture.manager.completeSignRequest('request-2', '0xsignature-b', '{"signature":"0xsignature-b"}', '3')
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    expect(fixture.rows.get('request-2')).toMatchObject({
      status: 'completed',
      signature: expect.stringMatching(/^0xsignature-[ab]$/)
    })
    expect(fixture.getSaveCount()).toBe(1)
    expect(fixture.getLockCount()).toBe(2)
  })
})
