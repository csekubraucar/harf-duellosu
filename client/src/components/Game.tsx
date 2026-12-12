import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { RoomState, User } from '../../../shared/types.ts';
import type { GameClient } from '../socket.ts';
import { PlayerList } from './PlayerList.tsx';

const ROUND_MS = 20_000;

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export function Game({ room, me, client }: { room: RoomState; me: User; client: GameClient }) {
  const [guess, setGuess] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sunucu ile tarayıcı saati arasındaki fark.
  const offsetRef = useRef(0);
  useEffect(() => {
    offsetRef.current = room.serverNow - Date.now();
  }, [room.serverNow]);

  const now = useNow(true) + offsetRef.current;
  const myStatus = room.players.find((p) => p.userId === me.id)?.status ?? 'waiting';
  const canAnswer = room.phase === 'question' && myStatus === 'waiting';

  // Yeni harfe geçince kutuyu temizle.
  useEffect(() => {
    setGuess('');
    setFeedback(null);
    if (room.phase === 'question') inputRef.current?.focus();
  }, [room.index, room.phase]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!guess.trim() || !canAnswer) return;
    const res = await client.answer(guess).catch(() => null);
    if (!res) return setFeedback({ kind: 'bad', text: 'Bağlantı sorunu, tekrar dene.' });
    if (res.result === 'correct') setFeedback({ kind: 'ok', text: `Doğru! +${res.points}` });
    else if (res.result === 'wrong') {
      setFeedback({ kind: 'bad', text: 'Olmadı, tekrar dene.' });
      setGuess('');
    } else setFeedback({ kind: 'bad', text: res.error });
  };

  const pass = async () => {
    await client.pass().catch(() => {});
  };

  const remaining = room.roundEndsAt ? Math.max(0, room.roundEndsAt - now) : 0;
  const ratio = room.phase === 'question' ? remaining / ROUND_MS : 0;

  return (
    <div className="game">
      <div className="board card">
        <LetterRing room={room} />

        <div className="question">
          <div className="round muted">
            {Math.min(room.index + 1, room.total)} / {room.total}
          </div>
          {room.phase === 'question' ? (
            <>
              <div className="timer">
                <div className={`timer-fill ${ratio < 0.25 ? 'low' : ''}`} style={{ width: `${ratio * 100}%` }} />
              </div>
              <p className="hint">
                <strong>{room.letter}</strong> ile başlar
              </p>
              <p className="clue">{room.clue}</p>
              <form onSubmit={submit} className="row">
                <input
                  ref={inputRef}
                  value={guess}
                  onChange={(e) => setGuess(e.target.value)}
                  placeholder={canAnswer ? 'Cevabın…' : 'Diğerleri bekleniyor…'}
                  disabled={!canAnswer}
                  autoComplete="off"
                  maxLength={60}
                />
                <button className="primary" disabled={!canAnswer || !guess.trim()}>
                  Gönder
                </button>
                <button type="button" className="ghost" onClick={pass} disabled={!canAnswer}>
                  Pas
                </button>
              </form>
              {feedback && <div className={`feedback ${feedback.kind}`}>{feedback.text}</div>}
              {myStatus === 'passed' && <div className="feedback">Pas geçtin.</div>}
            </>
          ) : (
            <div className="reveal">
              <p className="muted">{room.letter} harfinin cevabı</p>
              <p className="answer">{room.answer}</p>
              <p className="muted small">
                Bilenler:{' '}
                {room.players.filter((p) => p.status === 'correct').map((p) => p.name).join(', ') || 'kimse bilemedi'}
              </p>
            </div>
          )}
        </div>
      </div>

      <aside className="card side">
        <h3>Skor tablosu</h3>
        <PlayerList players={room.players} me={me.id} showStatus />
        <p className="muted small">Oda: {room.code}</p>
      </aside>
    </div>
  );
}

function LetterRing({ room }: { room: RoomState }) {
  const n = room.letters.length;
  return (
    <div className="ring" aria-label="Harfler">
      {room.letters.map((l, i) => {
        const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
        const style = { left: `${50 + 42 * Math.cos(angle)}%`, top: `${50 + 42 * Math.sin(angle)}%` };
        const isNow = i === room.index && room.phase !== 'finished';
        return (
          <span key={i} className={`ring-letter ${l.result} ${isNow ? 'now' : ''}`} style={style}>
            {l.letter}
          </span>
        );
      })}
      <div className="ring-center">{room.letter ?? ''}</div>
    </div>
  );
}
