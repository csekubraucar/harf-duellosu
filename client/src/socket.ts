import { io, type Socket } from 'socket.io-client';
import type { Ack, AnswerResult } from '../../shared/types.ts';

export type GameClient = ReturnType<typeof createGameClient>;

export function createGameClient(): { socket: Socket } & ReturnType<typeof actions> {
  const socket = io({ withCredentials: true, autoConnect: true });
  return { socket, ...actions(socket) };
}

function call<T>(socket: Socket, event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    socket.timeout(5000).emit(event, payload, (err: Error | null, res: T) => (err ? reject(new Error('Sunucu yanıt vermedi.')) : resolve(res)));
  });
}

function actions(socket: Socket) {
  return {
    createRoom: () => call<Ack<{ code: string }>>(socket, 'room:create'),
    joinRoom: (code: string) => call<Ack<{ code: string }>>(socket, 'room:join', { code }),
    leaveRoom: () => call<Ack>(socket, 'room:leave'),
    start: () => call<Ack>(socket, 'game:start'),
    answer: (guess: string) => call<AnswerResult>(socket, 'game:answer', { guess }),
    pass: () => call<Ack>(socket, 'game:pass'),
  };
}
