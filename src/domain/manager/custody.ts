import { Repository } from 'typeorm/repository/Repository'
import { CustodyKeyRecordDO, IdentityAccountLinkDO, IdentityPasskeyCredentialDO } from '../mapper/entity'
import { SingletonDataSource } from '../facade/datasource'

export class CustodyManager {
  private keyRecordRepository: Repository<CustodyKeyRecordDO>

  constructor() {
    this.keyRecordRepository = SingletonDataSource.get().getRepository(CustodyKeyRecordDO)
  }

  async countActivePasskeys(subject: string): Promise<number> {
    const ds = SingletonDataSource.get()
    const link = await ds.getRepository(IdentityAccountLinkDO).findOne({
      where: {
        chainKey: 'eip155:1',
        accountId: subject,
        status: 'active',
        revokedAt: '',
      },
    })
    if (!link) {
      return 0
    }
    const credentials = await ds.getRepository(IdentityPasskeyCredentialDO).findBy({
      identityDid: link.identityDid,
    })
    return credentials.filter((credential) => !String(credential.revokedAt || '').trim()).length
  }

  async listKeyRecords(subject: string): Promise<CustodyKeyRecordDO[]> {
    return await this.keyRecordRepository.find({
      where: {
        subjectType: 'wallet_address',
        subjectId: subject,
      },
      order: {
        updatedAt: 'DESC',
      },
    })
  }

  async getKeyRecord(subject: string, walletId: string): Promise<CustodyKeyRecordDO | null> {
    return await this.keyRecordRepository.findOne({
      where: {
        subjectType: 'wallet_address',
        subjectId: subject,
        walletId,
      },
    })
  }

  async saveKeyRecordAtVersion(
    record: CustodyKeyRecordDO,
    expectedUpdatedAt?: string,
  ): Promise<CustodyKeyRecordDO> {
    const ds = SingletonDataSource.get()
    try {
      return await ds.transaction(async (manager) => {
        const repository = manager.getRepository(CustodyKeyRecordDO)
        const existing = await repository.findOne({
          where: {
            subjectType: record.subjectType,
            subjectId: record.subjectId,
            walletId: record.walletId,
          },
          lock: { mode: 'pessimistic_write' },
        })

        if (existing) {
          if (!expectedUpdatedAt || existing.updatedAt !== expectedUpdatedAt) {
            throw new Error('CUSTODY_RECORD_CONFLICT')
          }
          // updatedAt is the optimistic-lock token and is stored as text.
          // Guarantee strict monotonicity even when two saves land in the
          // same millisecond, otherwise a stale device could reuse the token.
          const previousUpdatedAt = Date.parse(existing.updatedAt)
          const nextUpdatedAt = new Date(
            Math.max(Date.now(), Number.isFinite(previousUpdatedAt) ? previousUpdatedAt + 1 : 0),
          ).toISOString()
          Object.assign(existing, record, {
            uid: existing.uid,
            createdAt: existing.createdAt,
            updatedAt: nextUpdatedAt,
            lastVerifiedAt: nextUpdatedAt,
          })
          return await repository.save(existing)
        }

        if (expectedUpdatedAt) {
          throw new Error('CUSTODY_RECORD_CONFLICT')
        }
        return await repository.save(record)
      })
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new Error('CUSTODY_RECORD_CONFLICT')
      }
      throw error
    }
  }

  async deleteKeyRecordAtVersion(subject: string, walletId: string, expectedUpdatedAt?: string): Promise<void> {
    await SingletonDataSource.get().transaction(async (manager) => {
      const repository = manager.getRepository(CustodyKeyRecordDO)
      const existing = await repository.findOne({
        where: { subjectType: 'wallet_address', subjectId: subject, walletId },
        lock: { mode: 'pessimistic_write' },
      })
      if (!existing) return
      if (!expectedUpdatedAt || existing.updatedAt !== expectedUpdatedAt) {
        throw new Error('CUSTODY_RECORD_CONFLICT')
      }
      await repository.remove(existing)
    })
  }
}

function isUniqueConstraintViolation(error: unknown): boolean {
  const candidate = error as { code?: unknown; driverError?: { code?: unknown }; cause?: { code?: unknown } }
  return candidate?.code === '23505'
    || candidate?.driverError?.code === '23505'
    || candidate?.cause?.code === '23505'
}
