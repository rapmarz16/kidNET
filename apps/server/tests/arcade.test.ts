import { once } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorsIn, loadSources, planStaging, scanPack } from '@kidnet/pack-builder';
import { arcadeServerMessageSchema, isAllowedSpdx, type ArcadeServerMessage } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { TRIVIA, WORDS } from '../src/arcade/banks.js';
import {
  DrawGuess, FamilyTrivia, FourInARow, chooseBotColumn, emptyBoard, landingRow, winningCells,
} from '../src/arcade/games.js';
import { registerArcadeModule } from '../src/arcade/index.js';
import { RoomManager } from '../src/arcade/rooms.js';
import { addContent } from './content.js';
import { ADA, BEN, MAC, household, type Browser } from './family.js';
import { onCleanup, testApp } from './helpers.js';

const PACKS_DIR = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const PLAY_SOURCES = fileURLToPath(new URL('../../../tools/pack-builder/play-sources.lock.json', import.meta.url));

type Ctx = Parameters<typeof registerArcadeModule>[1];

/** Ada (tier 2) and Ben (tier 3), each signed in on their own device. */
async function arcade(env: NodeJS.ProcessEnv = {}, profiles = [ADA, BEN]) {
  let ctx!: Ctx;
  const app = await testApp(
    { KIDNET_DEV_SIM: '1', ...env },
    {
      extraRoutes: (instance, context) => {
        ctx = context;
        registerArcadeModule(instance, context);
      },
    },
  );
  const family = await household(app, profiles);
  const ada = await family.signIn(MAC.ipad, family.ada);
  const ben = await family.signIn(MAC.tablet, family.ben, '5678');
  return { ...family, ctx, adaId: family.ada, benId: family.ben, ada, ben };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State = any;

class Player {
  readonly log: ArcadeServerMessage[] = [];
  /** Every byte received, for proving what was never sent. */
  raw = '';
  #waiting = new Set<() => void>();
  closeCode: number | null = null;

  constructor(readonly socket: WebSocket) {
    onCleanup(() => socket.terminate());
    socket.on('message', (data) => {
      this.raw += String(data);
      this.log.push(arcadeServerMessageSchema.parse(JSON.parse(String(data))));
      for (const wake of this.#waiting) wake();
    });
    socket.on('close', (code) => {
      this.closeCode = code;
      for (const wake of this.#waiting) wake();
    });
  }

  send(message: object) {
    this.socket.send(JSON.stringify(message));
  }

  move(move: object) {
    this.send({ type: 'move', move });
  }

  /** The newest full state. Drawing patches are not full states. */
  get state(): State {
    return this.log.flatMap((m) => (m.type === 'state' && 'status' in (m.state as object) ? [m] : [])).at(-1);
  }

  get match(): State {
    return this.state?.state.match;
  }

  async until<T>(check: () => T | null | undefined | false): Promise<T> {
    for (;;) {
      const value = check();
      if (value) return value;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timed out: ${String(check)}`)), 4000);
        const wake = () => {
          clearTimeout(timer);
          this.#waiting.delete(wake);
          resolve();
        };
        this.#waiting.add(wake);
      });
    }
  }

  /** The next message of a type, removing it from the log. */
  async next(type: ArcadeServerMessage['type']): Promise<State> {
    const index = await this.until(() => {
      const found = this.log.findIndex((message) => message.type === type);
      return found >= 0 && { found };
    });
    return this.log.splice(index.found, 1)[0];
  }

  async closed(): Promise<number> {
    await this.until(() => this.closeCode !== null);
    return this.closeCode!;
  }
}

async function port(app: FastifyInstance): Promise<number> {
  if (!app.server.listening) await app.listen({ host: '127.0.0.1', port: 0 });
  return (app.server.address() as AddressInfo).port;
}

async function connect(app: FastifyInstance, roomId: string, cookie?: string): Promise<Player> {
  const url = `ws://127.0.0.1:${await port(app)}/ws/arcade/${roomId}`;
  const player = new Player(new WebSocket(url, { headers: cookie ? { cookie } : {} }));
  await once(player.socket, 'open');
  return player;
}

async function newRoom(browser: Browser, game: string): Promise<string> {
  const response = await browser.post('/api/arcade/rooms', { game });
  expect(response.statusCode, response.body).toBe(201);
  return response.json().room.roomId;
}

/** Ada hosts, Ben joins on another device, and the match starts. */
async function match(game: string, env?: NodeJS.ProcessEnv, profiles = [ADA, BEN]) {
  const home = await arcade(env, profiles);
  const roomId = await newRoom(home.ada, game);
  const a = await connect(home.app, roomId, home.ada.cookie);
  await a.until(() => a.state);
  a.send({ type: 'join' });
  await a.next('join');
  const b = await connect(home.app, roomId, home.ben.cookie);
  await b.until(() => b.state);
  b.send({ type: 'join' });
  await b.next('join');
  b.send({ type: 'ready', ready: true });
  await a.until(() => a.state.players.some((player: State) => player.id === home.benId && player.ready));
  a.send({ type: 'start' });
  await Promise.all([a.next('start'), b.next('start')]);
  await Promise.all([a.until(() => a.match), b.until(() => b.match)]);
  return { ...home, roomId, a, b, byId: (id: string) => (id === home.adaId ? a : b) };
}

const rooms = async (browser: Browser) => (await browser.get('/api/arcade/rooms')).json().rooms;

describe('household leaderboards', () => {
  it('keeps each child\'s best, ranks them, and returns the personal best', async () => {
    const { ctx, ada, ben, adaId, benId } = await arcade();
    addContent(ctx.db, 'snake');
    const submit = (who: Browser, score: number, meta?: object) =>
      who.post('/api/arcade/scores/snake', { score, meta });

    expect((await ada.get('/api/arcade/scores/snake')).json()).toEqual({
      slug: 'snake', itemId: 'snake', scores: [], personalBest: null, cozyMode: false,
    });
    await submit(ada, 50, { level: 2 });
    await submit(ada, 20);
    const board = (await submit(ben, 90)).json();
    expect(board.scores).toMatchObject([
      { rank: 1, profileId: benId, name: 'Ben', avatarKey: 'owl', score: 90, meta: null },
      { rank: 2, profileId: adaId, name: 'Ada', avatarKey: 'fox', score: 50, meta: { level: 2 } },
    ]);
    expect(board.scores[0].accentColor).toMatch(/^#/);
    expect(board.personalBest.score).toBe(90);
    expect((await submit(ada, 90)).json().scores.map((entry: State) => entry.rank)).toEqual([1, 1]);
  });

  it('hides rankings in Cozy Mode for that child only, and remembers it', async () => {
    const { ctx, ada, ben, adaId } = await arcade();
    addContent(ctx.db, 'snake');
    await ben.post('/api/arcade/scores/snake', { score: 90 });
    const on = await ada.request('PUT', '/api/arcade/cozy-mode', { enabled: true });
    expect(on.json()).toEqual({ cozyMode: true });
    expect((await ada.post('/api/arcade/scores/snake', { score: 10 })).json()).toMatchObject({
      scores: [], cozyMode: true, personalBest: { score: 10 },
    });
    expect((await ben.get('/api/arcade/scores/snake')).json()).toMatchObject({ cozyMode: false, scores: [{}, {}] });
    expect(
      JSON.parse(
        ctx.db.prepare("SELECT value_json FROM system_config WHERE key = 'cozy_mode_profiles'").pluck().get() as string,
      ),
    ).toEqual([adaId]);
    await ada.request('PUT', '/api/arcade/cozy-mode', { enabled: false });
    expect((await ada.get('/api/arcade/scores/snake')).json().scores).toHaveLength(2);
  });

  it('forgets archived children, and prunes old low scores', async () => {
    const { ctx, parent, ada, ben, benId, adaId } = await arcade();
    addContent(ctx.db, 'snake');
    await ben.post('/api/arcade/scores/snake', { score: 90 });
    for (let score = 1; score <= 25; score++) await ada.post('/api/arcade/scores/snake', { score });
    const kept = ctx.db.prepare('SELECT min(score), count(*) FROM arcade_scores WHERE profile_id = ?').raw().get(adaId);
    expect(kept).toEqual([6, 20]);
    expect((await parent.request('DELETE', `/api/admin/profiles/${benId}`)).statusCode).toBeLessThan(300);
    expect((await ada.get('/api/arcade/scores/snake')).json().scores.map((entry: State) => entry.name)).toEqual(['Ada']);
  });

  it('refuses bad scores and unknown games', async () => {
    const { ctx, ada } = await arcade();
    addContent(ctx.db, 'snake');
    addContent(ctx.db, 'reader', { wing: 'learn' });
    for (const body of [
      {}, { score: -1 }, { score: 1.5 }, { score: 1_000_000_001 }, { score: '7' },
      { score: 1, meta: [] }, { score: 1, meta: { note: 'x'.repeat(1100) } },
    ]) {
      expect(await ada.outcome('POST', '/api/arcade/scores/snake', body)).toEqual([400, 'bad_request']);
    }
    expect((await ada.post('/api/arcade/scores/snake', { score: 1_000_000_000 })).statusCode).toBe(200);
    expect(await ada.outcome('GET', '/api/arcade/scores/nope')).toEqual([404, 'content_not_found']);
    expect(await ada.outcome('POST', '/api/arcade/scores/reader', { score: 1 })).toEqual([404, 'content_not_found']);
  });

  it('needs a signed-in child, permission and time', async () => {
    const { ctx, app, ada, ben, parent, advance, browser, adaId } = await arcade();
    addContent(ctx.db, 'snake');
    addContent(ctx.db, 'teen', { access_level_default: 'expanded' });
    const url = '/api/arcade/scores/snake';
    expect(await browser(MAC.visitor).outcome('GET', url)).toEqual([401, 'unauthenticated']);
    expect(await parent.outcome('POST', url, { score: 1 })).toEqual([403, 'child_required']);
    expect(await browser(MAC.visitor).outcome('PUT', '/api/arcade/cozy-mode', { enabled: true })).toEqual([401, 'unauthenticated']);
    for (const method of ['GET', 'POST'] as const) {
      expect(await ada.outcome(method, '/api/arcade/scores/teen', { score: 1 })).toEqual([403, 'age_gated']);
    }
    await parent.post(`/api/admin/profiles/${adaId}/pause`);
    expect(await ada.outcome('POST', url, { score: 1 })).toEqual([403, 'paused']);
    expect((await ben.post(url, { score: 1 })).statusCode).toBe(200);
    await parent.post(`/api/admin/profiles/${adaId}/resume`);

    const roomId = await newRoom(ada, 'family_trivia');
    const player = await connect(app, roomId, ada.cookie);
    await player.until(() => player.state);
    for (let i = 0; i < 6; i++) {
      player.send({ type: 'ready', ready: false });
      await advance(240);
    }
    expect(await ada.outcome('POST', url, { score: 1 })).toEqual([403, 'locked_quota']);
    expect(await ada.outcome('POST', '/api/arcade/rooms', { game: 'draw_guess' })).toEqual([403, 'locked_quota']);
    // Playing in a room is what used the time up, and the room closed for her when it did.
    expect(await player.closed()).toBe(4401);
    expect(await (await connect(app, 'ABCD', ada.cookie)).closed()).toBe(4401);
  });
});

describe('multiplayer rooms', () => {
  it('lists, filters and names rooms, and cleans them up when they empty', async () => {
    const { app, ada, ben } = await arcade();
    expect(await rooms(ada)).toEqual([]);
    const roomId = await newRoom(ada, 'four_in_a_row');
    expect(roomId).toMatch(/^[A-Z2-9]{4,8}$/);
    expect(await rooms(ben)).toEqual([
      {
        roomId, game: 'four_in_a_row', title: 'Four in a Row', hostName: 'Ada',
        status: 'open', playerCount: 0, maxPlayers: 2,
      },
    ]);
    expect((await ben.get('/api/arcade/rooms?game=draw_guess')).json().rooms).toEqual([]);
    expect(await ben.outcome('GET', '/api/arcade/rooms?game=poker')).toEqual([400, 'bad_request']);
    expect(await ben.outcome('POST', '/api/arcade/rooms', { game: 'poker' })).toEqual([400, 'bad_request']);

    const a = await connect(app, roomId.toLowerCase(), ada.cookie);
    a.send({ type: 'join' });
    await a.next('join');
    const b = await connect(app, roomId, ben.cookie);
    b.send({ type: 'join' });
    await a.until(() => a.state.players.length === 2);
    expect(await rooms(ben)).toMatchObject([{ playerCount: 2 }]);

    a.socket.close();
    await b.next('leave');
    expect(await rooms(ben)).toMatchObject([{ hostName: 'Ben', playerCount: 1 }]);
    b.send({ type: 'leave' });
    expect(await b.closed()).toBe(1000);
    expect(await rooms(ben)).toEqual([]);
    expect(await (await connect(app, roomId, ada.cookie)).closed()).toBe(4404);
  });

  it('rejects strangers, caregivers, and children without the Play Wing', async () => {
    const { app, ctx, ada, ben, parent, adaId } = await arcade();
    const roomId = await newRoom(ben, 'draw_guess');
    expect(await (await connect(app, roomId)).closed()).toBe(4401);
    expect(await (await connect(app, roomId, parent.cookie)).closed()).toBe(4401);

    const a = await connect(app, roomId, ada.cookie);
    a.send({ type: 'join' });
    await a.next('join');
    await parent.request('PUT', `/api/admin/profiles/${adaId}`, { enabledWings: ['learn'] });
    expect(await a.closed()).toBe(4401);
    expect(await (await connect(app, roomId, ada.cookie)).closed()).toBe(4401);
    expect(await ada.outcome('GET', '/api/arcade/rooms')).toEqual([200, undefined]);
    expect(await rooms(ada)).toEqual([]);
    expect(await ada.outcome('POST', '/api/arcade/rooms', { game: 'draw_guess' })).toEqual([403, 'wing_disabled']);

    // A parent can also close one game for one child.
    addContent(ctx.db, 'family-trivia', { is_enabled_global: 0 });
    expect(await ben.outcome('POST', '/api/arcade/rooms', { game: 'family_trivia' })).toEqual([403, 'global_disabled']);
  });

  it('closes the socket when the child signs out', async () => {
    const { app, ada } = await arcade();
    const a = await connect(app, await newRoom(ada, 'family_trivia'), ada.cookie);
    await a.until(() => a.state);
    await ada.post('/api/auth/logout');
    expect(await a.closed()).toBe(4401);
  });

  it('explains messages it cannot use, and stops floods', async () => {
    const { app, ada, ben } = await arcade();
    const roomId = await newRoom(ada, 'four_in_a_row');
    const a = await connect(app, roomId, ada.cookie);
    await a.until(() => a.state);
    const errorFor = async (player: Player, message: object | string) => {
      player.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
      return (await player.next('error')).error.code;
    };
    expect(await errorFor(a, 'nope')).toBe('invalid_json');
    expect(await errorFor(a, { type: 'cheat' })).toBe('invalid_message');
    expect(await errorFor(a, { type: 'start' })).toBe('not_joined');
    a.send({ type: 'join' });
    await a.next('join');
    expect(await errorFor(a, { type: 'start' })).toBe('not_enough_players');
    expect(await errorFor(a, { type: 'move', move: { kind: 'drop', col: 1 } })).toBe('not_started');
    const b = await connect(app, roomId, ben.cookie);
    b.send({ type: 'join' });
    await b.next('join');
    expect(await errorFor(b, { type: 'start' })).toBe('host_only');
    expect(await errorFor(a, { type: 'start' })).toBe('not_ready');
    for (let i = 0; i < 80; i++) a.send({ type: 'ready', ready: true });
    expect((await a.next('error')).error.code).toBe('too_fast');
  });

  it('closes promptly with players connected', async () => {
    const { app, a, b } = await match('family_trivia');
    const closed = Promise.all([once(a.socket, 'close'), once(b.socket, 'close')]);
    const started = performance.now();
    await app.close();
    await closed;
    expect(performance.now() - started).toBeLessThan(1500);
  });

  it('sweeps rooms that nobody came to', () => {
    const manager = new RoomManager(() => {});
    onCleanup(() => manager.close());
    const room = manager.create('draw_guess', { id: 'x', name: 'X', ageTier: 1 });
    manager.sweep(room.createdAt + 59_000);
    expect(manager.list()).toHaveLength(1);
    manager.sweep(room.createdAt + 61_000);
    expect(manager.list()).toHaveLength(0);
  });
});

describe('Draw & Guess on two devices', () => {
  it('plays a whole match without ever sending the word to a guesser', async () => {
    const { a, b, byId, adaId, benId } = await match('draw_guess');
    const tierTwo = WORDS[2].map((word) => word.text);
    for (let round = 1; round <= 4; round++) {
      await Promise.all([a, b].map((player) => player.until(() => player.match.round === round && player.match.phase === 'drawing')));
      const drawer = byId(a.match.drawerId);
      const guesser = drawer === a ? b : a;
      expect(a.state.turnPlayerId).toBe(a.match.drawerId);
      const { word } = drawer.match;
      // The youngest player, Ada, is in tier 2.
      expect(tierTwo).toContain(word);
      expect(guesser.match).toMatchObject({ word: null, wordPicture: null });
      expect(guesser.match.hint).toBe(word.replace(/[^ ]/g, '_'));
      guesser.raw = '';

      drawer.move({ kind: 'stroke', color: '#ff0000', width: 8, points: [[0, 0], [500.4, 1000]] });
      const patch = await guesser.until(() =>
        guesser.log.find((m) => m.type === 'state' && (m.state as State).patch === 'stroke') as State);
      expect(patch.state.stroke).toEqual({ color: '#ff0000', width: 8, points: [[0, 0], [500, 1000]] });
      guesser.log.splice(guesser.log.indexOf(patch), 1);

      guesser.move({ kind: 'stroke', color: '#ff0000', width: 8, points: [[0, 0]] });
      expect((await guesser.next('error')).error.code).toBe('not_your_turn');
      drawer.move({ kind: 'guess', text: word });
      expect((await drawer.next('error')).error.code).toBe('drawer_cannot_guess');
      drawer.move({ kind: 'stroke', color: 'red', width: 8, points: [[0, 0]] });
      expect((await drawer.next('error')).error.code).toBe('invalid_move');
      drawer.move({ kind: 'stroke', color: '#ff0000', width: 8, points: Array(201).fill([1, 1]) });
      expect((await drawer.next('error')).error.code).toBe('invalid_move');

      guesser.move({ kind: 'guess', text: 'zzz' });
      await guesser.until(() => guesser.match.guesses.some((guess: State) => guess.text === 'zzz'));
      expect(guesser.raw.toLowerCase()).not.toContain(word);

      guesser.move({ kind: 'guess', text: ` ${word.toUpperCase()}! ` });
      await guesser.until(() => guesser.match.phase === 'reveal');
      expect(guesser.match).toMatchObject({ word, strokes: [{ width: 8 }] });
      expect(guesser.match.guesses.at(-1)).toMatchObject({ text: null, correct: true });
      a.move({ kind: 'next' });
      b.move({ kind: 'next' });
    }
    const finish = await a.next('finish');
    await b.next('finish');
    expect([adaId, benId, null]).toContain(finish.winnerId);
    const { scores } = a.match;
    expect(scores[adaId]).toBeGreaterThan(200);
    expect(scores[benId]).toBeGreaterThan(200);
    expect(a.state.state.status).toBe('finished');
  });

  it('hides the word from a third player after somebody else has guessed it', () => {
    const seats = ['x', 'y', 'z'].map((id) => ({ id, name: id }));
    const game = new DrawGuess(seats, 3, 0);
    const drawer = game.turnPlayerId!;
    const [first, second] = seats.map((seat) => seat.id).filter((id) => id !== drawer) as [string, string];
    const word = game.view(drawer, 0).word as string;
    game.move(first, { kind: 'guess', text: word }, 1000);
    expect(game.view(first, 1000).word).toBe(word);
    for (const viewer of [second, null]) expect(JSON.stringify(game.view(viewer, 1000))).not.toContain(word);
    expect(() => game.move(first, { kind: 'guess', text: word }, 1000)).toThrow('already guessed');
    // Hints arrive as time passes, but never the whole word.
    while (game.view(second, 0).phase === 'drawing') {
      expect(game.view(second, 0).hint).toContain('_');
      game.timeout(game.deadline!);
    }
    expect(game.view(second, 0).word).toBe(word);
  });

  it('lets the drawer swap an unknown word once, and moves on when the drawer leaves', () => {
    const seats = ['x', 'y', 'z'].map((id) => ({ id, name: id }));
    const game = new DrawGuess(seats, 1, 0);
    const drawer = game.turnPlayerId!;
    const word = game.view(drawer, 0).word;
    expect(game.view(drawer, 0).wordPicture).toBeTruthy();
    game.move(drawer, { kind: 'skip' }, 0);
    expect(game.view(drawer, 0).word).not.toBe(word);
    expect(() => game.move(drawer, { kind: 'skip' }, 0)).toThrow('once');
    game.remove(drawer, 0);
    expect(game.view(null, 0).phase).toBe('reveal');
    game.timeout(10_000);
    expect(game.turnPlayerId).not.toBe(drawer);
    game.remove(game.turnPlayerId!, 0);
    expect(game.result).not.toBeNull();
  });
});

describe('Family Trivia on two devices', () => {
  it('plays a whole match, revealing answers only at the end of each question', async () => {
    const { a, b, adaId, benId } = await match('family_trivia');
    const bank = new Map(TRIVIA[2].map((question) => [question.question, question.answer]));
    const total = a.match.totalQuestions;
    for (let number = 1; number <= total; number++) {
      await Promise.all([a, b].map((player) => player.until(() => player.match.questionNumber === number && player.match.phase === 'question')));
      const { choices, question } = a.match;
      expect(b.match.choices).toEqual(choices);
      expect(new Set(choices).size).toBe(4);
      expect(a.match).toMatchObject({ correctIndex: null, answers: null, gained: null });
      const right = choices.indexOf(bank.get(question)!);
      expect(right).toBeGreaterThanOrEqual(0);

      a.move({ kind: 'answer', choiceIndex: right });
      await b.until(() => b.match.answeredIds.includes(adaId));
      expect(b.match).toMatchObject({ phase: 'question', correctIndex: null, answers: null, yourChoice: null });
      if (number === 1) {
        a.move({ kind: 'answer', choiceIndex: right });
        expect((await a.next('error')).error.code).toBe('already_answered');
        b.move({ kind: 'answer', choiceIndex: 4 });
        expect((await b.next('error')).error.code).toBe('invalid_move');
      }
      b.move({ kind: 'answer', choiceIndex: (right + 1) % 4 });
      await a.until(() => a.match.phase === 'reveal');
      expect(a.match).toMatchObject({ correctIndex: right, answers: { [adaId]: right } });
      a.move({ kind: 'next' });
      b.move({ kind: 'next' });
    }
    expect((await a.next('finish')).winnerId).toBe(adaId);
    expect((await b.next('finish')).winnerId).toBe(adaId);
    expect(a.match.scores[benId]).toBe(0);
    expect(a.match.scores[adaId]).toBeGreaterThanOrEqual(100 * total);
  });

  it('moves on when time runs out, and does not rush the youngest', () => {
    const game = new FamilyTrivia([{ id: 'x', name: 'X' }], 1, 0);
    const { choices, question } = game.view('x', 0) as { choices: string[]; question: string };
    const answer = TRIVIA[1].find((item) => item.question === question)!.answer;
    game.move('x', { kind: 'answer', choiceIndex: choices.indexOf(answer) }, 0);
    expect(game.view('x', 0).scores).toEqual({ x: 100 });
    while (!game.result) game.timeout(game.deadline!);
    expect(game.result).toEqual({ winnerId: 'x' });
  });

  it('has sound question and word banks for every age tier', () => {
    for (const tier of [1, 2, 3, 4] as const) {
      expect(new Set(TRIVIA[tier].map((question) => question.topic)).size).toBe(6);
      for (const { question, answer, wrong } of TRIVIA[tier]) {
        expect(new Set([answer, ...wrong]).size, question).toBe(4);
      }
      const words = WORDS[tier].map((word) => word.text);
      expect(new Set(words).size).toBe(words.length);
      // Eight drawers may each swap their word once.
      expect(words.length).toBeGreaterThanOrEqual(16);
      for (const word of words) expect(word).toMatch(/^[a-z]+(?: [a-z]+)*$/);
    }
  });
});

describe('Four in a Row', () => {
  it('plays a whole match on two devices, enforcing turns', async () => {
    const { a, b, byId, ada, adaId, benId } = await match('four_in_a_row');
    expect(await rooms(ada)).toMatchObject([{ status: 'in_progress', playerCount: 2 }]);
    const first = a.state.turnPlayerId;
    const second = first === adaId ? benId : adaId;
    byId(second).move({ kind: 'drop', col: 0 });
    expect((await byId(second).next('error')).error.code).toBe('not_your_turn');
    byId(first).move({ kind: 'drop', col: 7 });
    expect((await byId(first).next('error')).error.code).toBe('invalid_move');
    const discs = () => a.match.board.flat().filter(Boolean).length;
    for (let i = 0; i < 7; i++) {
      byId(i % 2 ? second : first).move({ kind: 'drop', col: i % 2 });
      await Promise.all([a.until(() => discs() === i + 1), b.until(() => b.match.board.flat().filter(Boolean).length === i + 1)]);
    }
    expect((await a.next('finish')).winnerId).toBe(first);
    expect((await b.next('finish')).winnerId).toBe(first);
    expect(a.match.winningCells).toHaveLength(4);
    expect(a.match.board[5][0]).toBe(a.match.discs[first]);

    // Another round needs everybody to say yes again.
    a.send({ type: 'start' });
    expect((await a.next('error')).error.code).toBe('not_ready');
    b.send({ type: 'ready', ready: true });
    await a.next('ready');
    await a.until(() => a.state.players.every((player: State) => player.id === adaId || player.ready));
    a.send({ type: 'start' });
    await b.next('start');
  });

  it('keeps a seat for a dropped connection, and gives the win when a player leaves', async () => {
    const { a, b, app, roomId, ben, adaId, benId } = await match('four_in_a_row');
    b.socket.terminate();
    await a.until(() => a.state.state.awayIds.includes(benId));
    const again = await connect(app, roomId, ben.cookie);
    again.send({ type: 'join' });
    await a.until(() => a.state.state.awayIds.length === 0);
    await again.until(() => again.match);
    again.send({ type: 'leave' });
    expect((await a.next('finish')).winnerId).toBe(adaId);
  });

  it('plays against the robot, which gives its chair to a person', async () => {
    const { app, ada, ben, adaId } = await arcade();
    const roomId = await newRoom(ada, 'four_in_a_row');
    const a = await connect(app, roomId, ada.cookie);
    a.send({ type: 'join' });
    await a.next('join');
    a.move({ kind: 'add_bot' });
    expect((await a.next('join')).player).toEqual({ id: 'bot', name: 'Robo', ready: true });

    const b = await connect(app, roomId, ben.cookie);
    b.send({ type: 'join' });
    expect((await a.next('leave')).playerId).toBe('bot');
    b.send({ type: 'leave' });
    await a.next('leave');
    a.move({ kind: 'add_bot' });
    await a.next('join');
    a.send({ type: 'start' });
    await a.next('start');
    const count = (disc: number) => a.match.board.flat().filter((cell: number) => cell === disc).length;
    await a.until(() => a.match && a.state.turnPlayerId === adaId);
    a.move({ kind: 'drop', col: 3 });
    const bots = count(a.match.discs.bot);
    await a.until(() => count(a.match.discs.bot) === bots + 1 && a.state.turnPlayerId === adaId);
    expect(count(a.match.discs[adaId])).toBe(1);
  });

  it('finds wins in every direction, and draws on a full board', () => {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
      const board = emptyBoard();
      for (let i = 0; i < 4; i++) board[1 + dr * i]![3 + dc * i] = 1;
      expect(winningCells(board, 1, 3)).toHaveLength(4);
      board[1 + dr]![3 + dc] = 2;
      expect(winningCells(board, 1, 3)).toBeNull();
    }
    const game = new FourInARow([{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], 2, 0);
    // Columns filled in this order never line up four.
    const order = [0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 2, 3, 2, 3, 3, 2, 3, 2, 2, 3, 2, 3, 4, 5, 4, 5, 5, 4, 5, 4, 4, 5, 4, 5, 6, 6, 6, 6, 6, 6];
    for (const col of order) if (!game.result) game.move(game.turnPlayerId!, { kind: 'drop', col }, 0);
    expect(game.result).toEqual({ winnerId: null });
  });

  it('has a robot that wins and blocks', () => {
    const board = emptyBoard();
    for (const col of [0, 1, 2]) board[5]![col] = 2;
    expect(chooseBotColumn(board, 1, 2)).toBe(3); // block
    for (const col of [4, 5, 6]) board[4]![col] = 1;
    board[4]![3] = 0;
    board[5]![3] = 2;
    expect(chooseBotColumn(board, 1, 1)).toBe(3); // win
    expect(landingRow(board, 3)).toBe(4);
  });
});

describe('built-in Play Wing packs', () => {
  const read = (path: string) => readFileSync(join(PACKS_DIR, path), 'utf8');

  it.each([['play-arcade', 3], ['play-starter', 12]])('%s passes the hygiene scan', async (slug, count) => {
    const { manifest, issues, files } = await scanPack(join(PACKS_DIR, slug));
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter((issue) => issue.code === 'external-url')).toEqual([]);
    expect(manifest!.pack.slug).toBe(slug);
    expect(manifest!.items).toHaveLength(count);
    for (const item of manifest!.items) {
      expect(item).toMatchObject({ wing: 'play', licenseSpdx: 'MIT', offlineVerified: true });
      expect(item.executionModel).toBe(slug === 'play-arcade' ? 'ws_multiplayer' : 'client_static');
      expect(files.map((file) => file.path)).toContain(item.thumbnail);
    }
  });

  it('registers both packs and serves games, shared files and player shells', async () => {
    const { ctx, ada } = await arcade({ KIDNET_PACKS_DIR: PACKS_DIR });
    for (const slug of ['play-arcade', 'play-starter']) ctx.registry.registerPack(join(PACKS_DIR, slug));
    expect(ctx.content.items().filter((item) => item.wing === 'play')).toHaveLength(15);
    for (const path of [
      '/apps/four-in-a-row/four-in-a-row/index.html',
      '/apps/four-in-a-row/shared/kidnet-arcade.js',
      '/apps/snake-garden/snake-garden/game.js',
      '/apps/snake-garden/shared/kidnet-play.js',
      ...['ruffle', 'scratch', 'tic80', 'wasm4'].map((name) => `/apps/snake-garden/runtimes/${name}-player.html`),
    ]) {
      expect((await ada.get(path)).statusCode, path).toBe(200);
    }
    expect((await ada.post('/api/arcade/scores/snake-garden', { score: 40 })).json().personalBest.score).toBe(40);
    await newRoom(ada, 'draw_guess');
  });

  it('shares identical session files between the packs', () => {
    for (const file of ['kidnet-session.js', 'kidnet-base.css']) {
      expect(read(`play-arcade/shared/${file}`)).toBe(read(`play-starter/shared/${file}`));
    }
  });
});

describe('play-sources.lock.json', () => {
  it('is valid, redistributable, and shares no slug with the packs or the Learn Wing', async () => {
    const sources = await loadSources(PLAY_SOURCES);
    expect(sources.every((source) => source.wing === 'play' && isAllowedSpdx(source.licenseSpdx))).toBe(true);
    expect(planStaging(sources, { tier: 'full' }).filter((step) => step.blocked)).toEqual([]);
    for (const type of ['game_html5', 'ruffle_swf', 'scratch_sb3', 'tic80_cart', 'wasm4_cart']) {
      expect(sources.map((source) => source.type)).toContain(type);
    }
    const taken = [
      ...(await loadSources()).map((source) => source.slug),
      ...['play-arcade', 'play-starter'].flatMap((pack) => readdirSync(join(PACKS_DIR, pack))),
    ];
    expect(sources.filter((source) => taken.includes(source.slug))).toEqual([]);
  });
});
