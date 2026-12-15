import { vi } from 'vitest'

const config = vi.hoisted(() => ({
  'issuer.baseUrl': 'https://node.example',
  'vault.audience': 'yeying-vault',
  'vault.tokenTtlMs': 5 * 60 * 1000,
}))

vi.mock('../src/config/runtime', () => ({
  getConfig: (key: string) => config[key as keyof typeof config],
}))

vi.mock('../src/security/secretVault', () => ({
  getRuntimeSecret: (name: string) => (
    name === 'ISSUER_PRIVATE_KEY' ? '11'.repeat(32) : ''
  ),
}))

const { issueVaultToken } = await import('../src/auth/vaultToken')
const { verifyNodeJwt } = await import('../src/security/nodeIssuer')

describe('vault token issuance', () => {
  it('issues a short-lived EdDSA access token for the Vault audience', () => {
    const result = issueVaultToken({
      subject: 'did:yeying:wid_test',
      deviceId: 'device-1',
      scopes: ['vault.read'],
    })
    const payload = verifyNodeJwt(result.token)
    expect(payload.iss).toBe('did:web:node.example')
    expect(payload.sub).toBe('did:yeying:wid_test')
    expect(payload.aud).toBe('yeying-vault')
    expect(payload.typ).toBe('access')
    expect(payload.scope).toBe('vault.read')
    expect(payload.deviceId).toBe('device-1')
    expect(payload.exp - payload.iat).toBe(5 * 60)
    expect(result.expiresAt).toBe(payload.exp)
  })

  it('uses the default read/write scopes', () => {
    const result = issueVaultToken({ subject: 'did:yeying:wid_test' })
    const payload = verifyNodeJwt(result.token)
    expect(payload.scope).toBe('vault.read vault.write')
  })

  it('rejects unknown scopes', () => {
    expect(() => issueVaultToken({
      subject: 'did:yeying:wid_test',
      scopes: ['vault.admin'],
    })).toThrow('VAULT_TOKEN_SCOPE_NOT_ALLOWED:vault.admin')
  })
})
