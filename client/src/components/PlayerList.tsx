import type { PlayerView } from '../../../shared/types.ts';

export function PlayerList({ players, me, showStatus = false }: { players: PlayerView[]; me: number; showStatus?: boolean }) {
  return (
    <ul className="players">
      {players.map((p) => (
        <li key={p.userId} className={`${p.userId === me ? 'me' : ''} ${p.connected ? '' : 'offline'}`}>
          <span className="name">
            {p.isHost && <span title="Oda sahibi">👑 </span>}
            {p.name}
            {!p.connected && <span className="muted small"> (bağlantı koptu)</span>}
          </span>
          {showStatus && p.status !== 'waiting' && (
            <span className={`status ${p.status}`}>{p.status === 'correct' ? '✓' : 'pas'}</span>
          )}
          <span className="score">{p.score}</span>
        </li>
      ))}
    </ul>
  );
}
