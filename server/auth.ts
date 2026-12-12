import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from './db.ts';
import type { User } from '../shared/types.ts';

export const SESSION_COOKIE = 'sid';
const SESSION_DAYS = 7;
export const SESSION_MAX_AGE_S = SESSION_DAYS * 24 * 60 * 60;

type UserRow = { id: number; email: string; name: string; password_hash: string; is_subscriber: number };

const toUser = (r: UserRow): User => ({ id: r.id, email: r.email, name: r.name, isSubscriber: r.is_subscriber === 1 });

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

export function validateRegistration(input: unknown): { ok: true; email: string; name: string; password: string } | { ok: false; error: string } {
  const { email, name, password } = (input ?? {}) as Record<string, unknown>;
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return { ok: false, error: 'Geçerli bir e-posta gir.' };
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 20) return { ok: false, error: 'Kullanıcı adı 2–20 karakter olmalı.' };
  if (typeof password !== 'string' || password.length < 8) return { ok: false, error: 'Şifre en az 8 karakter olmalı.' };
  return { ok: true, email: email.trim().toLowerCase(), name: name.trim(), password };
}

export function createUser(email: string, name: string, password: string): User | null {
  try {
    const row = db
      .prepare('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?) RETURNING *')
      .get(email, name, hashPassword(password)) as UserRow;
    return toUser(row);
  } catch (e) {
    if (String(e).includes('UNIQUE')) return null;
    throw e;
  }
}

export function login(email: string, password: string): User | null {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as UserRow | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  return toUser(row);
}

export function getUser(id: number): User | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  return row ? toUser(row) : null;
}

export function setSubscriber(id: number, value: boolean) {
  db.prepare('UPDATE users SET is_subscriber = ? WHERE id = ?').run(value ? 1 : 0, id);
}

export function createSession(userId: number): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, Date.now() + SESSION_MAX_AGE_S * 1000);
  return token;
}

export function deleteSession(token: string) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function userFromSession(token: string | undefined): User | null {
  if (!token) return null;
  const row = db
    .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?')
    .get(token, Date.now()) as UserRow | undefined;
  return row ? toUser(row) : null;
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
