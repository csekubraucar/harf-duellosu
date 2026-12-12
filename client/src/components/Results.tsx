import { useState } from 'react';
import type { RoomState, User } from '../../../shared/types.ts';
import type { GameClient } from '../socket.ts';

export function Results({ room, me, client, onLeave }: { room: RoomState; me: User; client: GameClient; onLeave: () => void }) {
  const [error, setError] = useState('');
  const isHost = room.hostId === me.id;
  const winner = room.players[0];
  const myLetters = room.letters;
  const correct = myLetters.filter((l) => l.result === 'correct').length;

  const rematch = async () => {
    setError('');
    const res = await client.start().catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (!res.ok) setError(res.error);
  };

  return (
    <div className="results card">
      <p className="muted">Oyun bitti</p>
      <h2 className="winner">{winner ? (winner.userId === me.id ? 'Kazandın! 🎉' : `${winner.name} kazandı!`) : 'Oyun bitti'}</h2>
      <p className="muted">
        Sen {myLetters.length} harften {correct} tanesini bildin.
      </p>

      <ol className="podium">
        {room.players.map((p, i) => (
          <li key={p.userId} className={p.userId === me.id ? 'me' : ''}>
            <span className="rank">{i + 1}</span>
            <span className="name">{p.name}</span>
            <span className="score">{p.score}</span>
          </li>
        ))}
      </ol>

      <div className="mini-letters">
        {myLetters.map((l, i) => (
          <span key={i} className={`ring-letter static ${l.result}`}>
            {l.letter}
          </span>
        ))}
      </div>

      {error && <div className="error">{error}</div>}
      <div className="row">
        {isHost ? (
          <button className="primary" onClick={rematch}>
            Rövanş
          </button>
        ) : (
          <p className="muted">Oda sahibi rövanş başlatabilir.</p>
        )}
        <button className="ghost" onClick={onLeave}>
          Odadan çık
        </button>
      </div>
    </div>
  );
}
