import { Express, Request, Response } from 'express';
import { fail, ok } from '../auth/envelope';
import { verifyAccessToken } from '../auth/siwe';
import { issueVaultToken } from '../auth/vaultToken';

const BASE_PATH = '/api/v1/public/auth/vault/token';

function parseBearerToken(req: Request): string {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader) return '';
  const [scheme, value] = authHeader.split(' ');
  if (scheme?.toLowerCase() === 'bearer') return String(value || '').trim();
  return authHeader;
}

function mapVaultTokenError(error: unknown): { status: number; message: string } {
  const message = error instanceof Error ? error.message : 'Vault token issuance failed';
  if (message.includes('SCOPE_NOT_ALLOWED') || message.includes('SUBJECT_REQUIRED') ||
      message.includes('DEVICE_ID_TOO_LONG') || message.includes('SCOPE_REQUIRED') ||
      message.includes('AUDIENCE_REQUIRED')) {
    return { status: 400, message };
  }
  if (message.includes('not configured') || message.includes('not ready') ||
      message.includes('ISSUER_PRIVATE_KEY')) {
    return { status: 503, message };
  }
  return { status: 500, message };
}

export function registerPublicVaultTokenRoutes(app: Express) {
  app.post(BASE_PATH, (req: Request, res: Response) => {
    const accessToken = parseBearerToken(req);
    if (!accessToken) {
      res.status(401).json(fail(401, 'Missing access token'));
      return;
    }
    const payload = verifyAccessToken(accessToken);
    if (!payload) {
      res.status(401).json(fail(401, 'Invalid or expired access token'));
      return;
    }

    try {
      const token = issueVaultToken({
        subject: payload.address,
        deviceId: typeof req.body?.deviceId === 'string' ? req.body.deviceId : undefined,
        scopes: Array.isArray(req.body?.scopes)
          ? req.body.scopes.map((item: unknown) => String(item || '').trim()).filter(Boolean)
          : undefined,
      });
      res.json(ok(token));
    } catch (error) {
      const mapped = mapVaultTokenError(error);
      res.status(mapped.status).json(fail(mapped.status, mapped.message));
    }
  });
}
