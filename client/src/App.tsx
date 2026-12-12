import { useEffect, useState } from 'react';
import type { RoomState, User } from '../../shared/types.ts';
import { api } from './api.ts';
import { createGameClient, type GameClient } from './socket.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Home } from './components/Home.tsx';
import { Lobby } from './components/Lobby.tsx';
import { Game } from './components/Game.tsx';
import { Results } from './components/Results.tsx';

const ROOM_KEY = 'hd:room';

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [client, setClient] = useState<GameClient | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    api.me().then(setUser, () => setUser(null));
  }, []);

  // Giriş yapılınca gerçek zamanlı bağlantıyı kur.
  useEffect(() => {
    if (!user) return;
    const c = createGameClient();
    c.socket.on('connect', async () => {
      setConnected(true);
      const saved = sessionStorage.getItem(ROOM_KEY);
      if (saved) {
        const res = await c.joinRoom(saved).catch(() => null);
        if (!res?.ok) sessionStorage.removeItem(ROOM_KEY);
      }
    });
    c.socket.on('disconnect', () => setConnected(false));
    c.socket.on('connect_error', (err) => {
      if (err.message === 'unauthorized') setUser(null);
    });
    c.socket.on('room:state', (s: RoomState) => {
      sessionStorage.setItem(ROOM_KEY, s.code);
      setRoom(s);
    });
    setClient(c);
    return () => {
      c.socket.disconnect();
      setClient(null);
      setRoom(null);
    };
  }, [user?.id]);

  const leave = async () => {
    await client?.leaveRoom().catch(() => {});
    sessionStorage.removeItem(ROOM_KEY);
    setRoom(null);
  };

  const logout = async () => {
    await leave();
    await api.logout().catch(() => {});
    setUser(null);
  };

  if (user === undefined) return <div className="center muted">Yükleniyor…</div>;
  if (!user) return <AuthScreen onAuth={setUser} />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">H</span> Harf Düellosu
        </div>
        <div className="topbar-right">
          {!connected && <span className="pill warn">Bağlanıyor…</span>}
          <span className="muted">
            {user.name}
            {user.isSubscriber && <span className="pill gold">Abone</span>}
          </span>
          <button className="link" onClick={logout}>
            Çıkış
          </button>
        </div>
      </header>

      <main>
        {!client || !room ? (
          client && <Home user={user} client={client} onUserChange={setUser} />
        ) : room.phase === 'lobby' ? (
          <Lobby room={room} me={user} client={client} onLeave={leave} />
        ) : room.phase === 'finished' ? (
          <Results room={room} me={user} client={client} onLeave={leave} />
        ) : (
          <Game room={room} me={user} client={client} />
        )}
      </main>
    </div>
  );
}
