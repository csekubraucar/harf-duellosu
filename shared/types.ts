// Sunucu ve arayüzün ortak kullandığı tipler.

export type User = {
  id: number;
  email: string;
  name: string;
  isSubscriber: boolean;
};

export type Phase = 'lobby' | 'question' | 'reveal' | 'finished';

export type PlayerView = {
  userId: number;
  name: string;
  score: number;
  connected: boolean;
  isHost: boolean;
  /** Bu turda cevap verdi mi (doğru ya da pas). Cevabın kendisi gizli kalır. */
  status: 'waiting' | 'correct' | 'passed';
};

export type LetterView = {
  letter: string;
  /** Bu oyuncu açısından harfin sonucu. */
  result: 'pending' | 'current' | 'correct' | 'passed' | 'missed';
};

export type RoomState = {
  code: string;
  phase: Phase;
  hostId: number;
  players: PlayerView[];
  letters: LetterView[];
  index: number;
  total: number;
  /** Sadece soru ve gösterim aşamasında dolu. */
  letter: string | null;
  clue: string | null;
  /** Sadece gösterim ve bitiş aşamasında gönderilir: soru sürerken cevap asla tarayıcıya gitmez. */
  answer: string | null;
  roundEndsAt: number | null;
  revealEndsAt: number | null;
  /** İstemcinin saat farkını hesaplaması için sunucu zamanı. */
  serverNow: number;
};

export type AnswerResult =
  | { result: 'correct'; points: number }
  | { result: 'wrong' }
  | { result: 'error'; error: string };

export type Ack<T = {}> = ({ ok: true } & T) | { ok: false; error: string };
