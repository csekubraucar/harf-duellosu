import { beforeAll, describe, expect, it } from 'vitest';

process.env.DB_PATH = ':memory:';
let auth: typeof import('../server/auth.ts');

beforeAll(async () => {
  auth = await import('../server/auth.ts');
});

describe('auth', () => {
  it('kayıt bilgilerini doğrular', () => {
    expect(auth.validateRegistration({ email: 'x', name: 'Ali', password: '12345678' }).ok).toBe(false);
    expect(auth.validateRegistration({ email: 'a@b.co', name: 'A', password: '12345678' }).ok).toBe(false);
    expect(auth.validateRegistration({ email: 'a@b.co', name: 'Ali', password: 'kısa' }).ok).toBe(false);
    expect(auth.validateRegistration({ email: ' A@B.co ', name: 'Ali', password: '12345678' })).toEqual({
      ok: true,
      email: 'a@b.co',
      name: 'Ali',
      password: '12345678',
    });
  });

  it('kullanıcı oluşturur, aynı e-postayı reddeder', () => {
    const u = auth.createUser('test@ornek.com', 'Test', 'gizlisifre');
    expect(u).toMatchObject({ email: 'test@ornek.com', name: 'Test', isSubscriber: false });
    expect(auth.createUser('test@ornek.com', 'Başka', 'gizlisifre')).toBeNull();
  });

  it('doğru şifreyle giriş yapar, yanlışla yapamaz', () => {
    expect(auth.login('TEST@ornek.com', 'gizlisifre')?.name).toBe('Test');
    expect(auth.login('test@ornek.com', 'yanlis')).toBeNull();
  });

  it('şifre düz metin olarak saklanmaz', () => {
    const stored = auth.hashPassword('gizlisifre');
    expect(stored).not.toContain('gizlisifre');
    expect(auth.verifyPassword('gizlisifre', stored)).toBe(true);
  });

  it('oturum açar, kapatır; abonelik güncellenir', () => {
    const u = auth.login('test@ornek.com', 'gizlisifre')!;
    const token = auth.createSession(u.id);
    expect(auth.userFromSession(token)?.id).toBe(u.id);
    auth.setSubscriber(u.id, true);
    expect(auth.userFromSession(token)?.isSubscriber).toBe(true);
    auth.deleteSession(token);
    expect(auth.userFromSession(token)).toBeNull();
    expect(auth.userFromSession('uydurma')).toBeNull();
  });

  it('cookie başlığını ayrıştırır', () => {
    expect(auth.parseCookies('a=1; sid=xyz%3D')).toEqual({ a: '1', sid: 'xyz=' });
  });
});
