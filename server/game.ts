// Oyunun saf mantığı: ağ ve veritabanından bağımsız, zaman dışarıdan verilir (test edilebilir).
import type { LetterView, Phase, PlayerView, RoomState } from '../shared/types.ts';

export type Question = {
  letter: string;
  clue: string;
  answer: string;
  alternatives?: string[];
};

export const ROUND_MS = 20_000;
export const REVEAL_MS = 4_000;
export const MAX_PLAYERS = 6;
export const LETTERS_PER_GAME = 10;
export const BASE_POINTS = 100;
export const MIN_POINTS = 10;
export const FIRST_BONUS = 50;

export const ALPHABET = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ'.split('');

/** Türkçe kurallarına göre küçültür, boşluk ve noktalama işaretlerini atar. */
export function normalize(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[âä]/g, 'a')
    .replace(/[îï]/g, 'i')
    .replace(/[ûü]/g, (c) => (c === 'û' ? 'u' : 'ü'))
    .replace(/[^a-zçğıöşü0-9]/g, '');
}

export function isCorrect(guess: string, q: Question): boolean {
  const g = normalize(guess);
  if (!g) return false;
  return [q.answer, ...(q.alternatives ?? [])].some((a) => normalize(a) === g);
}

/** Bankadan farklı harflere ait n soru seçer, alfabe sırasına dizer. */
export function pickQuestions(bank: Question[], n: number, rng: () => number = Math.random): Question[] {
  const byLetter = new Map<string, Question[]>();
  for (const q of bank) {
    const list = byLetter.get(q.letter) ?? [];
    list.push(q);
    byLetter.set(q.letter, list);
  }
  const letters = shuffle([...byLetter.keys()], rng).slice(0, n);
  return letters
    .map((l) => {
      const list = byLetter.get(l)!;
      return list[Math.floor(rng() * list.length)];
    })
    .sort((a, b) => ALPHABET.indexOf(a.letter) - ALPHABET.indexOf(b.letter));
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

type Player = { userId: number; name: string; score: number; connected: boolean; joinedAt: number };
type Response = { kind: 'correct' | 'passed'; points: number };
type Fail<E = string> = { ok: false; error: E };

export class Room {
  readonly code: string;
  hostId: number;
  phase: Phase = 'lobby';
  questions: Question[] = [];
  index = -1;
  roundEndsAt = 0;
  revealEndsAt = 0;
  private players = new Map<number, Player>();
  private responses = new Map<number, Response>();
  /** history[userId][i] = i. sorudaki sonuç */
  private history = new Map<number, ('correct' | 'passed' | 'missed')[]>();
  private joinCounter = 0;

  constructor(code: string, host: { id: number; name: string }) {
    this.code = code;
    this.hostId = host.id;
    this.addPlayer(host);
  }

  private addPlayer(u: { id: number; name: string }) {
    this.players.set(u.id, { userId: u.id, name: u.name, score: 0, connected: true, joinedAt: this.joinCounter++ });
  }

  get playerCount() {
    return this.players.size;
  }

  get connectedCount() {
    return [...this.players.values()].filter((p) => p.connected).length;
  }

  hasPlayer(userId: number) {
    return this.players.has(userId);
  }

  join(u: { id: number; name: string }): { ok: true } | Fail {
    const existing = this.players.get(u.id);
    if (existing) {
      existing.connected = true;
      return { ok: true };
    }
    if (this.phase !== 'lobby') return { ok: false, error: 'Oyun başladı, bu odaya artık katılamazsın.' };
    if (this.players.size >= MAX_PLAYERS) return { ok: false, error: 'Oda dolu.' };
    this.addPlayer(u);
    return { ok: true };
  }

  /** Bağlantı koptu: oyuncu yerini (ve puanını) korur, geri gelebilir. */
  disconnect(userId: number) {
    const p = this.players.get(userId);
    if (p) p.connected = false;
  }

  /** Oyuncu kendi isteğiyle çıktı. */
  leave(userId: number) {
    if (!this.players.has(userId)) return;
    if (this.phase === 'lobby') this.players.delete(userId);
    else this.players.get(userId)!.connected = false;
    if (this.hostId === userId) {
      const next = [...this.players.values()]
        .filter((p) => p.connected && p.userId !== userId)
        .sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) this.hostId = next.userId;
    }
  }

  start(userId: number, questions: Question[], now: number): { ok: true } | Fail {
    if (userId !== this.hostId) return { ok: false, error: 'Oyunu sadece oda sahibi başlatabilir.' };
    if (this.phase !== 'lobby' && this.phase !== 'finished') return { ok: false, error: 'Oyun zaten sürüyor.' };
    if (questions.length === 0) return { ok: false, error: 'Soru bulunamadı.' };
    // Rövanşta kopmuş oyuncular odadan düşer.
    for (const p of [...this.players.values()]) {
      if (!p.connected) this.players.delete(p.userId);
      else p.score = 0;
    }
    this.history.clear();
    for (const id of this.players.keys()) this.history.set(id, []);
    this.questions = questions;
    this.index = 0;
    this.beginRound(now);
    return { ok: true };
  }

  private beginRound(now: number) {
    this.phase = 'question';
    this.responses.clear();
    this.roundEndsAt = now + ROUND_MS;
    this.revealEndsAt = 0;
  }

  get current(): Question | null {
    return this.phase === 'question' || this.phase === 'reveal' ? this.questions[this.index] : null;
  }

  submit(userId: number, guess: string, now: number): { result: 'correct'; points: number } | { result: 'wrong' } | { result: 'error'; error: string } {
    if (this.phase !== 'question') return { result: 'error', error: 'Şu an cevap verilemez.' };
    if (!this.players.has(userId)) return { result: 'error', error: 'Bu odada değilsin.' };
    if (this.responses.has(userId)) return { result: 'error', error: 'Bu harfi zaten tamamladın.' };
    if (now > this.roundEndsAt) return { result: 'error', error: 'Süre doldu.' };
    if (!isCorrect(guess, this.questions[this.index])) return { result: 'wrong' };

    const remaining = Math.max(0, this.roundEndsAt - now) / ROUND_MS;
    const isFirst = ![...this.responses.values()].some((r) => r.kind === 'correct');
    const points = Math.max(MIN_POINTS, Math.round(BASE_POINTS * remaining)) + (isFirst ? FIRST_BONUS : 0);
    this.responses.set(userId, { kind: 'correct', points });
    this.players.get(userId)!.score += points;
    return { result: 'correct', points };
  }

  pass(userId: number): { ok: true } | Fail {
    if (this.phase !== 'question') return { ok: false, error: 'Şu an pas geçilemez.' };
    if (!this.players.has(userId)) return { ok: false, error: 'Bu odada değilsin.' };
    if (this.responses.has(userId)) return { ok: false, error: 'Bu harfi zaten tamamladın.' };
    this.responses.set(userId, { kind: 'passed', points: 0 });
    return { ok: true };
  }

  private allResponded() {
    const active = [...this.players.values()].filter((p) => p.connected);
    return active.length > 0 && active.every((p) => this.responses.has(p.userId));
  }

  /** Zamanlayıcının her tıkta çağırdığı fonksiyon. Durum değiştiyse true döner. */
  tick(now: number): boolean {
    if (this.phase === 'question' && (now >= this.roundEndsAt || this.allResponded())) {
      for (const id of this.players.keys()) {
        const r = this.responses.get(id);
        this.history.get(id)?.push(r ? r.kind : 'missed');
      }
      this.phase = 'reveal';
      this.revealEndsAt = now + REVEAL_MS;
      return true;
    }
    if (this.phase === 'reveal' && now >= this.revealEndsAt) {
      this.index++;
      if (this.index >= this.questions.length) {
        this.phase = 'finished';
        this.index = this.questions.length;
      } else {
        this.beginRound(now);
      }
      return true;
    }
    return false;
  }

  /** Oyuncuya özel durum. Soru sürerken doğru cevap kesinlikle içinde yer almaz. */
  view(forUserId: number, now: number): RoomState {
    const players: PlayerView[] = [...this.players.values()]
      .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
      .map((p) => {
        const r = this.phase === 'question' || this.phase === 'reveal' ? this.responses.get(p.userId) : undefined;
        return {
          userId: p.userId,
          name: p.name,
          score: p.score,
          connected: p.connected,
          isHost: p.userId === this.hostId,
          status: r ? r.kind : 'waiting',
        };
      });
    const mine = this.history.get(forUserId) ?? [];
    const letters: LetterView[] = this.questions.map((q, i) => ({
      letter: q.letter,
      result: i < mine.length ? mine[i] : i === this.index && this.phase === 'question' ? 'current' : 'pending',
    }));
    const q = this.current;
    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      players,
      letters,
      index: this.index,
      total: this.questions.length,
      letter: q?.letter ?? null,
      clue: q?.clue ?? null,
      answer: this.phase === 'reveal' && q ? q.answer : null,
      roundEndsAt: this.phase === 'question' ? this.roundEndsAt : null,
      revealEndsAt: this.phase === 'reveal' ? this.revealEndsAt : null,
      serverNow: now,
    };
  }
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private rooms = new Map<string, Room>();
  private userRoom = new Map<number, string>();
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  get size() {
    return this.rooms.size;
  }

  all() {
    return this.rooms.values();
  }

  get(code: string) {
    return this.rooms.get(code.trim().toUpperCase());
  }

  roomOf(userId: number) {
    const code = this.userRoom.get(userId);
    return code ? this.rooms.get(code) : undefined;
  }

  create(user: { id: number; name: string; isSubscriber: boolean }): { ok: true; room: Room } | Fail {
    if (!user.isSubscriber) return { ok: false, error: 'Oda kurmak abonelere özel.' };
    this.leaveCurrent(user.id);
    let code: string;
    do {
      code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(this.rng() * CODE_CHARS.length)]).join('');
    } while (this.rooms.has(code));
    const room = new Room(code, user);
    this.rooms.set(code, room);
    this.userRoom.set(user.id, code);
    return { ok: true, room };
  }

  join(user: { id: number; name: string }, code: string): { ok: true; room: Room } | Fail {
    const room = this.get(code);
    if (!room) return { ok: false, error: 'Bu kodla bir oda bulunamadı.' };
    if (this.userRoom.get(user.id) !== room.code) this.leaveCurrent(user.id);
    const res = room.join(user);
    if (!res.ok) return res;
    this.userRoom.set(user.id, room.code);
    return { ok: true, room };
  }

  /** Oyuncuyu bulunduğu odadan çıkarır; boşalan oda silinir. Çıktığı odayı döner. */
  leaveCurrent(userId: number): Room | undefined {
    const room = this.roomOf(userId);
    this.userRoom.delete(userId);
    if (!room) return undefined;
    room.leave(userId);
    this.cleanup(room);
    return room;
  }

  /** Bağlı kimse kalmadıysa odayı siler. */
  cleanup(room: Room) {
    if (room.connectedCount > 0) return;
    this.rooms.delete(room.code);
    for (const [uid, code] of this.userRoom) if (code === room.code) this.userRoom.delete(uid);
  }
}
