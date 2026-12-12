import { useState, type FormEvent } from 'react';
import type { User } from '../../../shared/types.ts';
import { api } from '../api.ts';

export function AuthScreen({ onAuth }: { onAuth: (u: User) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      onAuth(mode === 'login' ? await api.login(email, password) : await api.register(email, name, password));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <div className="card auth">
        <h1 className="logo">
          <span className="brand-mark big">H</span>
          Harf Düellosu
        </h1>
        <p className="muted">Arkadaşlarınla harf harf, ipucu ipucu yarış.</p>

        <div className="tabs">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>
            Giriş yap
          </button>
          <button className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>
            Kayıt ol
          </button>
        </div>

        <form onSubmit={submit} className="stack">
          <input type="email" placeholder="E-posta" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          {mode === 'register' && (
            <input placeholder="Kullanıcı adı" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={20} />
          )}
          <input
            type="password"
            placeholder="Şifre (en az 8 karakter)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={mode === 'register' ? 8 : 1}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
          {error && <div className="error">{error}</div>}
          <button className="primary" disabled={busy}>
            {mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}
          </button>
        </form>
      </div>
    </div>
  );
}
