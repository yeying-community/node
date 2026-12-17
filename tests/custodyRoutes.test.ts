import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { runWithRequestContext } from '../src/common/requestContext'
import { mockClass } from './support/mockClass'

const manager = {
  countActivePasskeys: vi.fn().mockResolvedValue(1),
  listKeyRecords: vi.fn().mockResolvedValue([]),
  saveKeyRecordAtVersion: vi.fn(),
  deleteKeyRecordAtVersion: vi.fn(),
}
vi.doMock('../src/common/permission', () => ({
  ensureUserActive: vi.fn(),
  ensureUserCanWriteBusinessData: vi.fn(),
}))
vi.doMock('../src/domain/manager/custody', () => ({ CustodyManager: mockClass(() => manager) }))
const { registerPublicCustodyRoutes } = await import('../src/routes/public/custody')

const address = '0x1111111111111111111111111111111111111111'
const expectedUpdatedAt = '2026-09-01T00:00:00.000Z'
let server: Server
let url: string

beforeAll(async () => {
  const app = express()
  app.use(express.json())
  app.use((_req, _res, next) => runWithRequestContext({ address, authType: 'jwt' }, next))
  registerPublicCustodyRoutes(app)
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance))
  })
  url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1/public/custody'
})

afterAll(() => new Promise<void>((resolve, reject) => {
  server.close(error => error ? reject(error) : resolve())
}))

describe('custody HTTP version contract', () => {
  it('advertises version checks and returns the stored version without the encrypted payload', async () => {
    const status = await fetch(url + '/status')
    expect(await status.json()).toMatchObject({ data: { versionedWrites: true, passkeyBound: true } })
    manager.saveKeyRecordAtVersion.mockImplementationOnce(async record => ({ ...record, updatedAt: expectedUpdatedAt }))
    const response = await fetch(url + '/secrets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ walletId: 'w', ciphertext: 'fixture' }),
    })
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.data.record.updatedAt).toBe(expectedUpdatedAt)
    expect(body.data.record).not.toHaveProperty('ciphertext')
    expect(manager.saveKeyRecordAtVersion).toHaveBeenCalledWith(expect.objectContaining({ subjectId: address }), undefined)
  })

  it.each(['POST', 'DELETE'])('forwards the original version and returns HTTP 409 for stale %s', async method => {
    const write = method === 'POST' ? manager.saveKeyRecordAtVersion : manager.deleteKeyRecordAtVersion
    write.mockRejectedValueOnce(new Error('CUSTODY_RECORD_CONFLICT'))
    const response = await fetch(url + (method === 'POST' ? '/secrets' : '/secrets/w'), {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(method === 'POST' ? { walletId: 'w', ciphertext: 'fixture', expectedUpdatedAt } : { expectedUpdatedAt }),
    })
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: 409, message: 'CUSTODY_RECORD_CONFLICT', data: null })
    if (method === 'POST') {
      expect(write).toHaveBeenCalledWith(expect.objectContaining({ subjectId: address, walletId: 'w' }), expectedUpdatedAt)
    } else {
      expect(write).toHaveBeenCalledWith(address, 'w', expectedUpdatedAt)
    }
  })
})
