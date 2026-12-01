import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.js';
import { config } from './config.js';

export const SESSION_COOKIE = 'fyr_owner_session';
const SESSION_TTL_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

declare global {
  namespace Express {
    interface Request {
      isOwner: boolean;
    }
  }
}

function hashToken(token: string): string {
  return crypto.createHmac('sha256', config.sessionSecret).update(token).digest('hex');
}

export function createSession(res: Response, userAgent = ''): void {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
  db.prepare('INSERT INTO sessions (token_hash, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    now.toISOString(),
    expiresAt.toISOString(),
    userAgent.slice(0, 200)
  );

  res.cookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isSecureCookie,
    expires: expiresAt,
    path: '/',
  });
}

export function clearSession(req: Request, res: Response): void {
  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (typeof rawToken === 'string' && rawToken.length > 0) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
  }
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function attachAuth(req: Request, _res: Response, next: NextFunction): void {
  req.isOwner = false;
  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (typeof rawToken === 'string' && rawToken.length > 10) {
    const tokenHash = hashToken(rawToken);
    const row = db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?').get(tokenHash) as
      | { expires_at: string }
      | undefined;
    if (row && new Date(row.expires_at).getTime() > Date.now()) {
      req.isOwner = true;
    } else if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
  }
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction): void {
  if (!req.isOwner) {
    res.status(403).json({ error: 'Доступ только для владельца' });
    return;
  }
  next();
}

export interface AuthRequestRow {
  id: string;
  code: string;
  status: 'pending' | 'approved' | 'denied' | 'consumed';
  created_at: string;
  expires_at: string;
  tg_message_id: number | null;
}

export function cleanupExpiredAuthRequests(): void {
  db.prepare('DELETE FROM auth_requests WHERE expires_at < ?').run(new Date().toISOString());
}

export function createMagicLoginCode(): { id: string; code: string } {
  cleanupExpiredAuthRequests();
  const id = crypto.randomUUID();
  const code = crypto.randomBytes(24).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 3 * 60 * 1000); // 3 min

  db.prepare(
    'INSERT INTO auth_requests (id, code, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, code, 'approved', now.toISOString(), expiresAt.toISOString());

  return { id, code };
}

export function consumeMagicLoginCode(code: string): boolean {
  cleanupExpiredAuthRequests();
  const row = db.prepare('SELECT * FROM auth_requests WHERE code = ?').get(code) as unknown as
    | AuthRequestRow
    | undefined;
  if (!row || row.status !== 'approved') return false;
  if (new Date(row.expires_at).getTime() <= Date.now()) return false;

  db.prepare("UPDATE auth_requests SET status = 'consumed' WHERE id = ?").run(row.id);
  return true;
}

export function createPushAuthRequest(): AuthRequestRow {
  cleanupExpiredAuthRequests();
  const id = crypto.randomUUID();
  const code = crypto.randomBytes(16).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 2 * 60 * 1000); // 2 min

  db.prepare(
    'INSERT INTO auth_requests (id, code, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, code, 'pending', now.toISOString(), expiresAt.toISOString());

  return getAuthRequest(id)!;
}

export function getAuthRequest(id: string): AuthRequestRow | null {
  const row = db.prepare('SELECT * FROM auth_requests WHERE id = ?').get(id) as unknown as
    | AuthRequestRow
    | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now() && row.status === 'pending') {
    return { ...row, status: 'denied' };
  }
  return row;
}

export function setAuthRequestStatus(id: string, status: 'approved' | 'denied'): boolean {
  const existing = getAuthRequest(id);
  if (!existing || existing.status !== 'pending') return false;
  db.prepare('UPDATE auth_requests SET status = ? WHERE id = ?').run(status, id);
  return true;
}

export function setAuthRequestMessageId(id: string, messageId: number): void {
  db.prepare('UPDATE auth_requests SET tg_message_id = ? WHERE id = ?').run(messageId, id);
}

export function claimApprovedAuthRequest(id: string): boolean {
  const existing = getAuthRequest(id);
  if (!existing || existing.status !== 'approved') return false;
  if (new Date(existing.expires_at).getTime() <= Date.now()) return false;
  db.prepare("UPDATE auth_requests SET status = 'consumed' WHERE id = ?").run(id);
  return true;
}
