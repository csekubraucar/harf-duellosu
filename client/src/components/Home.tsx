import { useState, type FormEvent } from 'react';
import type { User } from '../../../shared/types.ts';
import { api } from '../api.ts';
import type { GameClient } from '../socket.ts';

export function Home({ user, client, onUserChange }: { user: User; client: GameClient; onUserChange: (u: User) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError('');
    setBusy(true);
    try {
      const res = await fn();
      if (!res.ok) setError(res.error ?? 'İşlem başarısız.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const join = (e: FormEvent) => {
    e.preventDefault();
    void run(() => client.joinRoom(code));
  };

  const subscribe = () =>
    run(async () => {
      onUserChange(await api.subscribe());
      return { ok: true };
    });

  return (
    <div className="home">
      <section className="card">
        <h2>Oda kur</h2>
        <p className="muted">Bir oda aç, kodu arkadaşlarınla paylaş. En fazla 6 kişi.</p>
        {user.isSubscriber ? (
          <button className="primary" disabled={busy} onClick={() => run(client.createRoom)}>
            Yeni oda oluştur
          </button>
        ) : (
          <>
            <p className="note">Oda kurmak abonelere özel. Odaya katılmak için abonelik gerekmez.</p>
            <button className="primary" disabled={busy} onClick={subscribe}>
              Deneme aboneliğini başlat
            </button>
          </>
        )}
      </section>

      <section className="card">
        <h2>Odaya katıl</h2>
        <p className="muted">Arkadaşının verdiği 6 haneli kodu gir.</p>
        <form onSubmit={join} className="row">
          <input
            className="code-input"
            placeholder="ABC123"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={6}
            required
          />
          <button disabled={busy || code.length < 6}>Katıl</button>
        </form>
      </section>

      {error && <div className="error wide">{error}</div>}

      <section className="card how wide">
        <h2>Nasıl oynanır?</h2>
        <ol>
          <li>Her turda bir harf ve bir ipucu gelir. Cevap o harfle başlar.</li>
          <li>Herkes aynı anda tahmin eder. Ne kadar hızlıysan o kadar çok puan alırsın.</li>
          <li>Harfi ilk bilen +50 bonus kazanır. Yanlışsa tekrar deneyebilirsin.</li>
          <li>Bilemiyorsan pas geç. 10 harfin sonunda en yüksek puan kazanır.</li>
        </ol>
      </section>
    </div>
  );
}
