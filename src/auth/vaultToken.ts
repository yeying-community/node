import { randomUUID } from 'crypto';
import { getConfig } from '../config/runtime';
import { getNodeIssuerDid, signNodeJwt } from '../security/nodeIssuer';

export const DEFAULT_VAULT_AUDIENCE = 'yeying-vault';
export const DEFAULT_VAULT_SCOPES = ['vault.read', 'vault.write'] as const;
const ALLOWED_VAULT_SCOPES = new Set([
  'vault.read',
  'vault.write',
  'vault.share',
  'vault.recovery',
]);
const MIN_TTL_MS = 60 * 1000;
const MAX_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TTL_MS = 5 * 60 * 1000;

export type VaultTokenInput = {
  subject: string;
  deviceId?: string;
  scopes?: string[];
};

export type VaultTokenResult = {
  token: string;
  issuer: string;
  subject: string;
  audience: string;
  scopes: string[];
  deviceId?: string;
  issuedAt: number;
  expiresAt: number;
  tokenId: string;
};

function normalizeSubject(value: string): string {
  const subject = String(value || '').trim();
  if (!subject) throw new Error('VAULT_TOKEN_SUBJECT_REQUIRED');
  return subject;
}

function normalizeDeviceId(value?: string): string | undefined {
  const deviceId = String(value || '').trim();
  if (!deviceId) return undefined;
  if (deviceId.length > 128) throw new Error('VAULT_TOKEN_DEVICE_ID_TOO_LONG');
  return deviceId;
}

function normalizeScopes(value?: string[]): string[] {
  const requested = Array.isArray(value) && value.length > 0
    ? value
    : [...DEFAULT_VAULT_SCOPES];
  const scopes = Array.from(new Set(requested.map((item) => String(item || '').trim()).filter(Boolean)));
  if (scopes.length === 0) throw new Error('VAULT_TOKEN_SCOPE_REQUIRED');
  for (const scope of scopes) {
    if (!ALLOWED_VAULT_SCOPES.has(scope)) {
      throw new Error(`VAULT_TOKEN_SCOPE_NOT_ALLOWED:${scope}`);
    }
  }
  return scopes;
}

function tokenTtlMs(): number {
  const configured = Number(getConfig<number>('vault.tokenTtlMs'));
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_TTL_MS;
  return Math.min(Math.max(Math.floor(configured), MIN_TTL_MS), MAX_TTL_MS);
}

export function issueVaultToken(input: VaultTokenInput): VaultTokenResult {
  const subject = normalizeSubject(input.subject);
  const deviceId = normalizeDeviceId(input.deviceId);
  const scopes = normalizeScopes(input.scopes);
  const audience = String(getConfig<string>('vault.audience') || DEFAULT_VAULT_AUDIENCE).trim();
  if (!audience) throw new Error('VAULT_TOKEN_AUDIENCE_REQUIRED');

  const issuer = getNodeIssuerDid();
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + Math.floor(tokenTtlMs() / 1000);
  const tokenId = `vault_${randomUUID()}`;
  const claims: Record<string, unknown> = {
    iss: issuer,
    sub: subject,
    aud: audience,
    typ: 'access',
    scope: scopes.join(' '),
    iat: now,
    nbf: now,
    exp: expiresAt,
    jti: tokenId,
  };
  if (deviceId) claims.deviceId = deviceId;

  return {
    token: signNodeJwt(claims),
    issuer,
    subject,
    audience,
    scopes,
    deviceId,
    issuedAt: now,
    expiresAt,
    tokenId,
  };
}
