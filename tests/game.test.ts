import { describe, expect, it } from 'vitest';
import {
  ALPHABET,
  BASE_POINTS,
  FIRST_BONUS,
  MAX_PLAYERS,
  MIN_POINTS,
  REVEAL_MS,
  ROUND_MS,
  Room,
  RoomManager,
  isCorrect,
  normalize,
  pickQuestions,
  type Question,
} from '../server/game.ts';
import { QUESTIONS } from '../server/data/questions.ts';

const Q: Question[] = [
  { letter: 'A', clue: 'Türkiye’nin başkenti', answer: 'Ankara' },
  { letter: 'V', clue: 'En büyük göl', answer: 'Van Gölü', alternatives: ['Van'] },
];
const alice = { id: 1, name: 'Ayşe', isSubscriber: true };
const bob = { id: 2, name: 'Barış', isSubscriber: false };
const T0 = 1_000_000;

function startedRoom(players = [alice, bob]) {
  const room = new Room('ABC123', players[0]);
  for (const p of players.slice(1)) room.join(p);
  room.start(players[0].id, Q, T0);
  return room;
}

describe('normalize / isCorrect', () => {
  it('Türkçe büyük-küçük harf kurallarına uyar', () => {
    expect(normalize('İSTANBUL')).toBe('istanbul');
    expect(normalize('IRAK')).toBe('ırak');
    expect(normalize('  Van Gölü! ')).toBe('vangölü');
  });

  it('alternatif cevapları ve boşluk farklarını kabul eder', () => {
    expect(isCorrect('van', Q[1])).toBe(true);
    expect(isCorrect('VAN GÖLÜ', Q[1])).toBe(true);
    expect(isCorrect('vangolu', Q[1])).toBe(false);
    expect(isCorrect('   ', Q[0])).toBe(false);
  });
});

describe('pickQuestions', () => {
  it('farklı harflerden n soru seçer ve alfabe sırasına dizer', () => {
    const picked = pickQuestions(QUESTIONS, 10);
    const letters = picked.map((q) => q.letter);
    expect(picked).toHaveLength(10);
    expect(new Set(letters).size).toBe(10);
    const idx = letters.map((l) => ALPHABET.indexOf(l));
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('soru bankasındaki her cevap kendi harfiyle başlar', () => {
    for (const q of QUESTIONS) expect(q.answer.toLocaleUpperCase('tr-TR').startsWith(q.letter), q.answer).toBe(true);
  });
});

describe('Room: katılım', () => {
  it('oda dolunca yeni oyuncu alınmaz', () => {
    const room = new Room('X', alice);
    for (let i = 2; i <= MAX_PLAYERS; i++) expect(room.join({ id: i, name: `p${i}` }).ok).toBe(true);
    expect(room.join({ id: 99, name: 'fazla' })).toEqual({ ok: false, error: 'Oda dolu.' });
  });

  it('oyun başladıktan sonra yeni oyuncu katılamaz ama kopan oyuncu geri dönebilir', () => {
    const room = startedRoom();
    expect(room.join({ id: 3, name: 'Cem' }).ok).toBe(false);
    room.disconnect(bob.id);
    expect(room.join(bob).ok).toBe(true);
  });

  it('oyunu sadece oda sahibi başlatabilir', () => {
    const room = new Room('X', alice);
    room.join(bob);
    expect(room.start(bob.id, Q, T0).ok).toBe(false);
    expect(room.start(alice.id, Q, T0).ok).toBe(true);
  });

  it('oda sahibi lobiden çıkarsa sahiplik diğer oyuncuya geçer', () => {
    const room = new Room('X', alice);
    room.join(bob);
    room.leave(alice.id);
    expect(room.hostId).toBe(bob.id);
    expect(room.playerCount).toBe(1);
  });
});

describe('Room: puanlama ve turlar', () => {
  it('ilk doğru cevap bonus alır, hızlı olan daha çok puan alır', () => {
    const room = startedRoom();
    const a = room.submit(alice.id, 'ankara', T0 + ROUND_MS / 4);
    const b = room.submit(bob.id, 'Ankara', T0 + ROUND_MS / 2);
    expect(a).toEqual({ result: 'correct', points: BASE_POINTS * 0.75 + FIRST_BONUS });
    expect(b).toEqual({ result: 'correct', points: BASE_POINTS * 0.5 });
  });

  it('son saniyede bile en az MIN_POINTS verir', () => {
    const room = startedRoom();
    expect(room.submit(alice.id, 'ankara', T0 + ROUND_MS)).toEqual({ result: 'correct', points: MIN_POINTS + FIRST_BONUS });
  });

  it('yanlış cevap turu bitirmez, tekrar denenebilir; doğru bildikten sonra tekrar cevap verilemez', () => {
    const room = startedRoom();
    expect(room.submit(alice.id, 'adana', T0 + 1000)).toEqual({ result: 'wrong' });
    expect(room.tick(T0 + 1000)).toBe(false);
    expect(room.submit(alice.id, 'ankara', T0 + 2000).result).toBe('correct');
    expect(room.submit(alice.id, 'ankara', T0 + 3000).result).toBe('error');
  });

  it('herkes cevaplayınca ya da pas geçince tur hemen kapanır', () => {
    const room = startedRoom();
    room.submit(alice.id, 'ankara', T0 + 1000);
    expect(room.tick(T0 + 1000)).toBe(false);
    room.pass(bob.id);
    expect(room.tick(T0 + 1100)).toBe(true);
    expect(room.phase).toBe('reveal');
  });

  it('bağlantısı kopan oyuncu beklenmez', () => {
    const room = startedRoom();
    room.disconnect(bob.id);
    room.submit(alice.id, 'ankara', T0 + 1000);
    expect(room.tick(T0 + 1000)).toBe(true);
  });

  it('süre dolunca tur kapanır, gösterimden sonra sıradaki harfe, en sonda bitişe geçer', () => {
    const room = startedRoom();
    expect(room.tick(T0 + ROUND_MS)).toBe(true);
    expect(room.phase).toBe('reveal');
    expect(room.submit(alice.id, 'ankara', T0 + ROUND_MS + 10).result).toBe('error');

    const t1 = T0 + ROUND_MS + REVEAL_MS;
    expect(room.tick(t1)).toBe(true);
    expect(room.phase).toBe('question');
    expect(room.current?.letter).toBe('V');

    room.tick(t1 + ROUND_MS);
    room.tick(t1 + ROUND_MS + REVEAL_MS);
    expect(room.phase).toBe('finished');
  });

  it('harf geçmişi her oyuncu için ayrı tutulur', () => {
    const room = startedRoom();
    room.submit(alice.id, 'ankara', T0 + 1000);
    room.pass(bob.id);
    room.tick(T0 + 1000);
    expect(room.view(alice.id, T0).letters[0].result).toBe('correct');
    expect(room.view(bob.id, T0).letters[0].result).toBe('passed');
  });

  it('rövanşta puanlar sıfırlanır', () => {
    const room = startedRoom();
    room.submit(alice.id, 'ankara', T0 + 1000);
    room.tick(T0 + ROUND_MS);
    room.tick(T0 + ROUND_MS + REVEAL_MS);
    room.tick(T0 + 2 * ROUND_MS + REVEAL_MS);
    room.tick(T0 + 2 * ROUND_MS + 2 * REVEAL_MS);
    expect(room.phase).toBe('finished');
    expect(room.start(alice.id, Q, T0 + 100_000).ok).toBe(true);
    expect(room.view(alice.id, T0).players.every((p) => p.score === 0)).toBe(true);
  });
});

describe('Room.view: hile önleme', () => {
  it('soru sürerken doğru cevap gönderilmez, gösterimde gönderilir', () => {
    const room = startedRoom();
    const during = room.view(alice.id, T0);
    expect(during.answer).toBeNull();
    expect(JSON.stringify(during)).not.toContain('Ankara');

    room.tick(T0 + ROUND_MS);
    expect(room.view(alice.id, T0).answer).toBe('Ankara');
  });
});

describe('RoomManager', () => {
  it('abone olmayan oda kuramaz ama katılabilir', () => {
    const m = new RoomManager();
    expect(m.create(bob).ok).toBe(false);
    const created = m.create(alice);
    if (!created.ok) throw new Error('oda kurulamadı');
    expect(created.room.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(m.join(bob, created.room.code.toLowerCase()).ok).toBe(true);
    expect(m.roomOf(bob.id)).toBe(created.room);
  });

  it('olmayan oda kodu hata verir', () => {
    expect(new RoomManager().join(bob, 'ZZZZZZ').ok).toBe(false);
  });

  it('herkes çıkınca oda silinir', () => {
    const m = new RoomManager();
    const created = m.create(alice);
    if (!created.ok) throw new Error();
    m.join(bob, created.room.code);
    m.leaveCurrent(alice.id);
    expect(m.size).toBe(1);
    m.leaveCurrent(bob.id);
    expect(m.size).toBe(0);
  });

  it('başka odaya geçen oyuncu eski odadan çıkar', () => {
    const m = new RoomManager();
    const r1 = m.create(alice);
    const r2 = m.create({ id: 3, name: 'Cem', isSubscriber: true });
    if (!r1.ok || !r2.ok) throw new Error();
    m.join(bob, r1.room.code);
    m.join(bob, r2.room.code);
    expect(r1.room.hasPlayer(bob.id)).toBe(false);
    expect(r2.room.hasPlayer(bob.id)).toBe(true);
  });
});
