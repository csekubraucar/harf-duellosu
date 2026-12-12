import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Server, type Socket } from 'socket.io';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
  createSession,
  createUser,
  deleteSession,
  getUser,
  login,
  parseCookies,
  setSubscriber,
  userFromSession,
  validateRegistration,
} from './auth.ts';
import { LETTERS_PER_GAME, RoomManager, pickQuestions, type Room } from './game.ts';
import { QUESTIONS } from './data/questions.ts';
import type { Ack, AnswerResult, RoomState, User } from '../shared/types.ts';

const PORT = Number(process.env.PORT ?? 3001);
const PROD = process.env.NODE_ENV === 'production';
const DISCONNECT_GRACE_MS = 30_000;

// ---------- HTTP API ----------
const app = express();
app.use(express.json({ limit: '10kb' }));

function setSessionCookie(res: express.Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_S}${PROD ? '; Secure' : ''}`,
  );
}

function currentUser(req: express.Request): User | null {
  return userFromSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
}

app.post('/api/register', (req, res) => {
  const v = validateRegistration(req.body);
  if (!v.ok) return res.status(400).json({ error: v.error });
  const user = createUser(v.email, v.name, v.password);
  if (!user) return res.status(409).json({ error: 'Bu e-posta ile zaten bir hesap var.' });
  setSessionCookie(res, createSession(user.id));
  res.status(201).json(user);
});

app.post('/api/login', (req, res) => {
  const { email, password } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'E-posta ve şifre gerekli.' });
  const user = login(email, password);
  if (!user) return res.status(401).json({ error: 'E-posta ya da şifre hatalı.' });
  setSessionCookie(res, createSession(user.id));
  res.json(user);
});

app.post('/api/logout', (req, res) => {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) deleteSession(token);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  res.status(204).end();
});

app.get('/api/me', (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Giriş yapılmadı.' });
  res.json(user);
});

// Geçici: gerçek ödeme (Stripe) eklenene kadar tek tıkla deneme aboneliği.
app.post('/api/subscribe', (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Giriş yapılmadı.' });
  setSubscriber(user.id, true);
  res.json(getUser(user.id));
});

const distDir = resolve('dist');
if (PROD && existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/(api|socket\.io)\/).*/, (_req, res) => res.sendFile(resolve(distDir, 'index.html')));
}

// ---------- Gerçek zamanlı oyun ----------
const httpServer = createServer(app);
const io = new Server(httpServer);
const rooms = new RoomManager();

type SocketData = { user: User };
type GameSocket = Socket<any, any, any, SocketData>;

io.use((socket, next) => {
  const user = userFromSession(parseCookies(socket.handshake.headers.cookie)[SESSION_COOKIE]);
  if (!user) return next(new Error('unauthorized'));
  (socket as GameSocket).data.user = user;
  next();
});

async function broadcast(room: Room) {
  const now = Date.now();
  for (const s of await io.in(room.code).fetchSockets()) {
    const state: RoomState = room.view((s.data as SocketData).user.id, now);
    s.emit('room:state', state);
  }
}

function sendState(socket: GameSocket, room: Room) {
  socket.emit('room:state', room.view(socket.data.user.id, Date.now()));
}

async function leaveSocketRooms(socket: GameSocket) {
  for (const r of socket.rooms) if (r !== socket.id) await socket.leave(r);
}

io.on('connection', (raw) => {
  const socket = raw as GameSocket;
  const userId = socket.data.user.id;

  socket.on('room:create', async (_: unknown, ack: (a: Ack<{ code: string }>) => void) => {
    const fresh = getUser(userId); // abonelik durumu bağlantıdan sonra değişmiş olabilir
    if (!fresh) return ack?.({ ok: false, error: 'Kullanıcı bulunamadı.' });
    const previous = rooms.roomOf(userId);
    const res = rooms.create(fresh);
    if (!res.ok) return ack?.(res);
    if (previous && previous !== res.room) void broadcast(previous);
    await leaveSocketRooms(socket);
    await socket.join(res.room.code);
    ack?.({ ok: true, code: res.room.code });
    sendState(socket, res.room);
  });

  socket.on('room:join', async (payload: { code?: unknown }, ack: (a: Ack<{ code: string }>) => void) => {
    if (typeof payload?.code !== 'string') return ack?.({ ok: false, error: 'Oda kodu gerekli.' });
    const previous = rooms.roomOf(userId);
    const res = rooms.join(socket.data.user, payload.code);
    if (!res.ok) return ack?.(res);
    if (previous && previous !== res.room) void broadcast(previous);
    await leaveSocketRooms(socket);
    await socket.join(res.room.code);
    ack?.({ ok: true, code: res.room.code });
    void broadcast(res.room);
  });

  socket.on('room:leave', async (_: unknown, ack?: (a: Ack) => void) => {
    const room = rooms.leaveCurrent(userId);
    await leaveSocketRooms(socket);
    ack?.({ ok: true });
    if (room) void broadcast(room);
  });

  socket.on('game:start', (_: unknown, ack?: (a: Ack) => void) => {
    const room = rooms.roomOf(userId);
    if (!room) return ack?.({ ok: false, error: 'Bir odada değilsin.' });
    const res = room.start(userId, pickQuestions(QUESTIONS, LETTERS_PER_GAME), Date.now());
    ack?.(res);
    if (res.ok) void broadcast(room);
  });

  socket.on('game:answer', (payload: { guess?: unknown }, ack?: (a: AnswerResult) => void) => {
    const room = rooms.roomOf(userId);
    if (!room) return ack?.({ result: 'error', error: 'Bir odada değilsin.' });
    const guess = typeof payload?.guess === 'string' ? payload.guess.slice(0, 60) : '';
    const res = room.submit(userId, guess, Date.now());
    ack?.(res);
    if (res.result === 'correct') {
      room.tick(Date.now()); // herkes cevapladıysa turu hemen kapat
      void broadcast(room);
    }
  });

  socket.on('game:pass', (_: unknown, ack?: (a: Ack) => void) => {
    const room = rooms.roomOf(userId);
    if (!room) return ack?.({ ok: false, error: 'Bir odada değilsin.' });
    const res = room.pass(userId);
    ack?.(res);
    if (res.ok) {
      room.tick(Date.now());
      void broadcast(room);
    }
  });

  socket.on('disconnect', async () => {
    const room = rooms.roomOf(userId);
    if (!room) return;
    // Aynı kullanıcının başka sekmesi hâlâ odadaysa bağlı saymaya devam et.
    const others = (await io.in(room.code).fetchSockets()).some((s) => (s.data as SocketData).user.id === userId);
    if (others) return;
    room.disconnect(userId);
    void broadcast(room);
    setTimeout(() => rooms.cleanup(room), DISCONNECT_GRACE_MS);
  });
});

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.all()) if (room.tick(now)) void broadcast(room);
}, 250);

httpServer.listen(PORT, () => {
  console.log(`Harf Düellosu sunucusu: http://localhost:${PORT}`);
});
