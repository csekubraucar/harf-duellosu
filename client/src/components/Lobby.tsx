import { useState } from 'react';
import type { RoomState, User } from '../../../shared/types.ts';
import type { GameClient } from '../socket.ts';
import { PlayerList } from './PlayerList.tsx';

export function Lobby({ room, me, client, onLeave }: { room: RoomState; me: User; client: GameClient; onLeave: () => void }) {
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === me.id;

  const start = async () => {
    setError('');
    const res = await client.start().catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (!res.ok) setError(res.error);
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="lobby card">
      <p className="muted">Oda kodu</p>
      <button className="room-code" onClick={copy} title="Kopyala">
        {room.code}
      </button>
      <p className="muted small">{copied ? 'Kopyalandı!' : 'Kodu arkadaşlarına gönder, bu kodla katılsınlar.'}</p>

      <h3>Oyuncular ({room.players.length}/6)</h3>
      <PlayerList players={room.players} me={me.id} />

      {error && <div className="error">{error}</div>}
      <div className="row">
        {isHost ? (
          <button className="primary" onClick={start}>
            Oyunu başlat
          </button>
        ) : (
          <p className="muted">Oda sahibinin oyunu başlatması bekleniyor…</p>
        )}
        <button className="ghost" onClick={onLeave}>
          Odadan çık
        </button>
      </div>
    </div>
  );
}
