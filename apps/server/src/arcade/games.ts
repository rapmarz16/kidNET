import type { AgeTier } from '@kidnet/shared';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { TRIVIA, WORDS, type TriviaQuestion, type Word } from './banks.js';

export const GAME_KINDS = ['draw_guess', 'family_trivia', 'four_in_a_row'] as const;
export type GameKind = (typeof GAME_KINDS)[number];

export const BOT_ID = 'bot';

export interface Seat {
  id: string;
  name: string;
}

/**
 * The rules of one match. The server alone decides what happens, and each player is only sent
 * `view(theirId)`, so nothing secret ever reaches a browser that should not have it.
 *
 * `now` is monotonic milliseconds. The room calls `timeout` once `deadline` has passed.
 */
export interface Game {
  readonly turnPlayerId: string | null;
  /** When `timeout` is next due, or `null` when only a player can move the game on. */
  readonly deadline: number | null;
  /** `winnerId` is `null` for a draw. */
  readonly result: { winnerId: string | null } | null;
  /** Throws an `ApiError` that explains a move that is not allowed. */
  move(playerId: string, move: Record<string, unknown>, now: number): MoveEffect;
  timeout(now: number): void;
  /** A player has gone for good. */
  remove(playerId: string, now: number): void;
  /** What one person may see. `null` is somebody who has not joined. */
  view(playerId: string | null, now: number): Record<string, unknown>;
}

/** Something small enough to send alone, instead of everybody's full view. */
export type MoveEffect = { patch: Record<string, unknown> } | void;

export interface GameInfo {
  title: string;
  /** Catalog item that opens this game, for the parent's rules about it. */
  slug: string;
  minPlayers: number;
  maxPlayers: number;
  hasBot: boolean;
  create(seats: Seat[], ageTier: AgeTier, now: number): Game;
}

export const GAMES: Readonly<Record<GameKind, GameInfo>> = {
  draw_guess: {
    title: 'Draw & Guess',
    slug: 'draw-guess',
    minPlayers: 2,
    maxPlayers: 8,
    hasBot: false,
    create: (seats, ageTier, now) => new DrawGuess(seats, ageTier, now),
  },
  family_trivia: {
    title: 'Family Trivia',
    slug: 'family-trivia',
    minPlayers: 1,
    maxPlayers: 8,
    hasBot: false,
    create: (seats, ageTier, now) => new FamilyTrivia(seats, ageTier, now),
  },
  four_in_a_row: {
    title: 'Four in a Row',
    slug: 'four-in-a-row',
    minPlayers: 2,
    maxPlayers: 2,
    hasBot: true,
    create: (seats, ageTier, now) => new FourInARow(seats, ageTier, now),
  },
};

const illegal = (code: string, message: string) => new ApiError(400, code, message);

function parseMove<T extends z.ZodType>(schema: T, move: unknown): z.output<T> {
  const parsed = schema.safeParse(move);
  if (!parsed.success) throw illegal('invalid_move', 'That move does not work in this game');
  return parsed.data;
}

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

const secondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));

/** Points of the people playing, and whoever is ahead. */
class Scoreboard {
  readonly #points = new Map<string, number>();

  constructor(seats: readonly Seat[]) {
    for (const { id } of seats) this.#points.set(id, 0);
  }

  add(id: string, points: number): void {
    this.#points.set(id, (this.#points.get(id) ?? 0) + points);
  }

  remove(id: string): void {
    this.#points.delete(id);
  }

  /** `null` when the lead is shared, or when nobody scored. */
  leader(): string | null {
    const ranked = [...this.#points].sort((a, b) => b[1] - a[1]);
    const [first, second] = ranked;
    if (!first || first[1] === 0 || first[1] === second?.[1]) return null;
    return first[0];
  }

  toJSON(): Record<string, number> {
    return Object.fromEntries(this.#points);
  }
}

// --- Draw & Guess ------------------------------------------------------------------

const DRAW_MS: Readonly<Record<AgeTier, number>> = { 1: 120_000, 2: 100_000, 3: 90_000, 4: 80_000 };
const DRAW_REVEAL_MS = 6_000;
/** The canvas is this many units on each side, whatever size it has on a screen. */
export const CANVAS_UNITS = 1000;
const MAX_STROKE_POINTS = 200;
/** Enough for a very busy drawing, and little enough to send to someone who reconnects. */
const MAX_DRAWING_POINTS = 12_000;
const MAX_DRAWING_STROKES = 3_000;
const MAX_GUESSES_SHOWN = 30;

const coordinate = z.number().min(0).max(CANVAS_UNITS).transform(Math.round);
const strokeSchema = z.object({
  kind: z.literal('stroke'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  width: z.number().min(1).max(100).transform(Math.round),
  points: z.array(z.tuple([coordinate, coordinate])).min(1).max(MAX_STROKE_POINTS),
});
const drawMoveSchema = z.discriminatedUnion('kind', [
  strokeSchema,
  z.object({ kind: z.literal('clear') }),
  z.object({ kind: z.literal('guess'), text: z.string().trim().min(1).max(40) }),
  z.object({ kind: z.literal('skip') }),
  z.object({ kind: z.literal('next') }),
]);
type Stroke = Omit<z.output<typeof strokeSchema>, 'kind'>;

interface Guess {
  playerId: string;
  /** `null` for a correct guess, because the word itself must stay secret. */
  text: string | null;
  correct: boolean;
}

/** Ignores case, accents, spaces and punctuation, so "Ice-Cream" matches "ice cream". */
const plain = (text: string) =>
  text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export class DrawGuess implements Game {
  result: Game['result'] = null;
  #phase: 'drawing' | 'reveal' = 'drawing';
  #seats: Seat[];
  readonly #scores: Scoreboard;
  readonly #words: Word[];
  /** Drawers still to come. The first one is drawing now. */
  #turns: string[];
  readonly #totalRounds: number;
  #round = 1;
  #word!: Word;
  /** Positions in the word that everybody may see. */
  #shown = new Set<number>();
  #hintTimes: number[] = [];
  #endsAt = 0;
  #strokes: Stroke[] = [];
  #pointCount = 0;
  #guesses: Guess[] = [];
  #solved: string[] = [];
  #skipped = false;
  #ready = new Set<string>();

  constructor(
    seats: Seat[],
    private readonly ageTier: AgeTier,
    now: number,
  ) {
    this.#seats = [...seats];
    this.#scores = new Scoreboard(seats);
    this.#words = shuffled(WORDS[ageTier]);
    const order = shuffled(seats.map((seat) => seat.id));
    // Small groups draw twice each, so that the game is not over in a minute.
    this.#turns = seats.length <= 3 ? [...order, ...order] : order;
    this.#totalRounds = this.#turns.length;
    this.#startRound(now);
  }

  get turnPlayerId(): string | null {
    return this.result ? null : (this.#turns[0] ?? null);
  }

  get deadline(): number | null {
    if (this.result) return null;
    return this.#phase === 'drawing' ? Math.min(this.#hintTimes[0] ?? Infinity, this.#endsAt) : this.#endsAt;
  }

  move(playerId: string, input: Record<string, unknown>, now: number): MoveEffect {
    const move = parseMove(drawMoveSchema, input);
    if (move.kind === 'next') {
      if (this.#phase !== 'reveal') throw illegal('wrong_phase', 'This round is not over yet');
      this.#ready.add(playerId);
      if (this.#ready.size >= this.#seats.length) this.#nextRound(now);
      return;
    }
    if (this.#phase !== 'drawing') throw illegal('wrong_phase', 'Wait for the next round');
    const isDrawer = playerId === this.turnPlayerId;
    if (move.kind === 'guess') {
      if (isDrawer) throw illegal('drawer_cannot_guess', 'You are drawing, so no telling!');
      return this.#guess(playerId, move.text, now);
    }
    if (!isDrawer) throw illegal('not_your_turn', 'Somebody else is drawing now');

    if (move.kind === 'skip') {
      if (this.#skipped) throw illegal('already_skipped', 'You can only swap your word once');
      if (this.#solved.length > 0) throw illegal('too_late', 'Somebody has already guessed it');
      this.#skipped = true;
      this.#dealWord(now);
      return;
    }
    if (move.kind === 'clear') {
      this.#clearCanvas();
      return { patch: { patch: 'clear' } };
    }
    const { color, width, points } = move;
    if (
      this.#pointCount + points.length > MAX_DRAWING_POINTS ||
      this.#strokes.length >= MAX_DRAWING_STROKES
    ) {
      throw illegal('canvas_full', 'The paper is full. Clear it to draw more');
    }
    const stroke = { color, width, points };
    this.#strokes.push(stroke);
    this.#pointCount += points.length;
    return { patch: { patch: 'stroke', stroke } };
  }

  timeout(now: number): void {
    if (this.result) return;
    if (this.#phase === 'reveal') this.#nextRound(now);
    else if (this.#hintTimes.length === 0 || now >= this.#endsAt) this.#reveal(now);
    else {
      this.#hintTimes.shift();
      const hidden = [...this.#word.text].flatMap((char, i) => (char === ' ' || this.#shown.has(i) ? [] : [i]));
      this.#shown.add(shuffled(hidden)[0]!);
    }
  }

  remove(playerId: string, now: number): void {
    const wasDrawing = playerId === this.turnPlayerId;
    this.#seats = this.#seats.filter((seat) => seat.id !== playerId);
    this.#scores.remove(playerId);
    this.#solved = this.#solved.filter((id) => id !== playerId);
    this.#ready.delete(playerId);
    // The current turn stays, so that the round it belongs to can finish.
    this.#turns = this.#turns.filter((id, index) => index === 0 || id !== playerId);
    if (this.#seats.length < GAMES.draw_guess.minPlayers) this.#finish();
    else if (this.#phase === 'drawing' && (wasDrawing || this.#everyoneSolved())) this.#reveal(now);
    else if (this.#phase === 'reveal' && this.#ready.size >= this.#seats.length) this.#nextRound(now);
  }

  view(playerId: string | null, now: number): Record<string, unknown> {
    const word = this.#word.text;
    const isOver = this.#phase === 'reveal' || this.result !== null;
    const knowsWord =
      isOver || (playerId !== null && (playerId === this.turnPlayerId || this.#solved.includes(playerId)));
    return {
      phase: this.#phase,
      round: this.#round,
      totalRounds: this.#totalRounds,
      drawerId: this.#turns[0] ?? null,
      hint: [...word].map((char, i) => (char === ' ' || this.#shown.has(i) ? char : '_')).join(''),
      word: knowsWord ? word : null,
      wordPicture: knowsWord ? (this.#word.picture ?? null) : null,
      canSkip: playerId === this.turnPlayerId && !this.#skipped && this.#solved.length === 0 && !isOver,
      strokes: this.#strokes,
      guesses: this.#guesses.slice(-MAX_GUESSES_SHOWN),
      solvedIds: this.#solved,
      readyIds: [...this.#ready],
      scores: this.#scores.toJSON(),
      secondsLeft: secondsLeft(this.#endsAt, now),
    };
  }

  #guess(playerId: string, text: string, now: number): void {
    // Somebody who knows the word could otherwise give it away in a second guess.
    if (this.#solved.includes(playerId)) throw illegal('already_guessed', 'You already guessed it!');
    const correct = plain(text) === plain(this.#word.text);
    this.#guesses.push({ playerId, text: correct ? null : text, correct });
    if (this.#guesses.length > MAX_GUESSES_SHOWN) this.#guesses.shift();
    if (!correct) return;
    const timeShare = Math.max(0, this.#endsAt - now) / DRAW_MS[this.ageTier];
    this.#scores.add(playerId, Math.max(50, 100 - 10 * this.#solved.length) + Math.round(50 * timeShare));
    this.#scores.add(this.#turns[0]!, 40);
    this.#solved.push(playerId);
    if (this.#everyoneSolved()) this.#reveal(now);
  }

  #everyoneSolved(): boolean {
    return this.#seats.every((seat) => seat.id === this.#turns[0] || this.#solved.includes(seat.id));
  }

  #startRound(now: number): void {
    this.#phase = 'drawing';
    this.#guesses = [];
    this.#solved = [];
    this.#skipped = false;
    this.#ready.clear();
    this.#dealWord(now);
  }

  #dealWord(now: number): void {
    this.#word = this.#words.pop()!;
    this.#shown.clear();
    this.#clearCanvas();
    const length = DRAW_MS[this.ageTier];
    this.#endsAt = now + length;
    const letters = plain(this.#word.text).length;
    // Never give away more than about a third of the word.
    this.#hintTimes = [0.5, 0.75].slice(0, Math.floor(letters / 3)).map((share) => now + length * share);
  }

  #clearCanvas(): void {
    this.#strokes = [];
    this.#pointCount = 0;
  }

  #reveal(now: number): void {
    this.#phase = 'reveal';
    this.#endsAt = now + DRAW_REVEAL_MS;
  }

  #nextRound(now: number): void {
    this.#turns.shift();
    if (this.#turns.length === 0) return this.#finish();
    this.#round += 1;
    this.#startRound(now);
  }

  #finish(): void {
    this.result = { winnerId: this.#scores.leader() };
  }
}

// --- Family Trivia -----------------------------------------------------------------

const QUESTIONS_PER_GAME = 8;
const QUESTION_MS: Readonly<Record<AgeTier, number>> = { 1: 40_000, 2: 30_000, 3: 25_000, 4: 20_000 };
const TRIVIA_REVEAL_MS = 7_000;

const triviaMoveSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('answer'), choiceIndex: z.int().min(0).max(3) }),
  z.object({ kind: z.literal('next') }),
]);

export class FamilyTrivia implements Game {
  readonly turnPlayerId = null;
  result: Game['result'] = null;
  #phase: 'question' | 'reveal' = 'question';
  #seats: Seat[];
  readonly #scores: Scoreboard;
  readonly #questions: Array<{ source: TriviaQuestion; choices: string[] }>;
  #index = 0;
  #answers = new Map<string, number>();
  #gained: Record<string, number> = {};
  #ready = new Set<string>();
  #endsAt: number;

  constructor(
    seats: Seat[],
    private readonly ageTier: AgeTier,
    now: number,
  ) {
    this.#seats = [...seats];
    this.#scores = new Scoreboard(seats);
    this.#questions = pickQuestions(TRIVIA[ageTier]).map((source) => ({
      source,
      choices: shuffled([source.answer, ...source.wrong]),
    }));
    this.#endsAt = now + QUESTION_MS[ageTier];
  }

  get deadline(): number | null {
    return this.result ? null : this.#endsAt;
  }

  move(playerId: string, input: Record<string, unknown>, now: number): void {
    const move = parseMove(triviaMoveSchema, input);
    if (move.kind === 'next') {
      if (this.#phase !== 'reveal') throw illegal('wrong_phase', 'This question is still open');
      this.#ready.add(playerId);
      if (this.#ready.size >= this.#seats.length) this.#nextQuestion(now);
      return;
    }
    if (this.#phase !== 'question') throw illegal('wrong_phase', 'Wait for the next question');
    if (this.#answers.has(playerId)) throw illegal('already_answered', 'You have already answered');
    this.#answers.set(playerId, move.choiceIndex);
    // Counted now, but not shown until everybody has answered. The youngest are never rushed.
    if (move.choiceIndex === this.#correctIndex()) {
      const share = this.ageTier === 1 ? 0 : Math.max(0, this.#endsAt - now) / QUESTION_MS[this.ageTier];
      this.#gained[playerId] = 100 + Math.round(50 * share);
    }
    if (this.#answers.size >= this.#seats.length) this.#reveal(now);
  }

  timeout(now: number): void {
    if (this.result) return;
    if (this.#phase === 'question') this.#reveal(now);
    else this.#nextQuestion(now);
  }

  remove(playerId: string, now: number): void {
    this.#seats = this.#seats.filter((seat) => seat.id !== playerId);
    this.#scores.remove(playerId);
    this.#answers.delete(playerId);
    delete this.#gained[playerId];
    this.#ready.delete(playerId);
    if (this.#seats.length < GAMES.family_trivia.minPlayers) this.#finish();
    else if (this.#phase === 'question' && this.#answers.size >= this.#seats.length) this.#reveal(now);
    else if (this.#phase === 'reveal' && this.#ready.size >= this.#seats.length) this.#nextQuestion(now);
  }

  view(playerId: string | null, now: number): Record<string, unknown> {
    const { source, choices } = this.#questions[this.#index]!;
    const isRevealed = this.#phase === 'reveal' || this.result !== null;
    return {
      phase: this.#phase,
      questionNumber: this.#index + 1,
      totalQuestions: this.#questions.length,
      topic: source.topic,
      question: source.question,
      choices,
      answeredIds: [...this.#answers.keys()],
      yourChoice: (playerId !== null ? this.#answers.get(playerId) : undefined) ?? null,
      correctIndex: isRevealed ? this.#correctIndex() : null,
      answers: isRevealed ? Object.fromEntries(this.#answers) : null,
      gained: isRevealed ? this.#gained : null,
      readyIds: [...this.#ready],
      scores: this.#scores.toJSON(),
      secondsLeft: secondsLeft(this.#endsAt, now),
    };
  }

  #correctIndex(): number {
    const { source, choices } = this.#questions[this.#index]!;
    return choices.indexOf(source.answer);
  }

  #reveal(now: number): void {
    this.#phase = 'reveal';
    this.#endsAt = now + TRIVIA_REVEAL_MS;
    for (const [id, points] of Object.entries(this.#gained)) this.#scores.add(id, points);
  }

  #nextQuestion(now: number): void {
    if (this.#index + 1 >= this.#questions.length) return this.#finish();
    this.#index += 1;
    this.#phase = 'question';
    this.#answers.clear();
    this.#gained = {};
    this.#ready.clear();
    this.#endsAt = now + QUESTION_MS[this.ageTier];
  }

  #finish(): void {
    this.result = { winnerId: this.#scores.leader() };
  }
}

/** A mix of topics: one question from each before a second from any. */
function pickQuestions(bank: readonly TriviaQuestion[]): TriviaQuestion[] {
  const seen = new Map<string, number>();
  return shuffled(bank)
    .map((question) => {
      const repeat = seen.get(question.topic) ?? 0;
      seen.set(question.topic, repeat + 1);
      return { question, repeat };
    })
    .sort((a, b) => a.repeat - b.repeat)
    .slice(0, QUESTIONS_PER_GAME)
    .map(({ question }) => question);
}

// --- Four in a Row -----------------------------------------------------------------

export const COLUMNS = 7;
export const ROWS = 6;
const BOT_DELAY_MS = 700;
/** How many moves ahead the bot looks. It plays more gently against younger children. */
const BOT_DEPTH: Readonly<Record<AgeTier, number>> = { 1: 1, 2: 2, 3: 4, 4: 6 };

type Disc = 0 | 1 | 2;
/** Rows from the top. */
export type Board = Disc[][];
type Cell = [row: number, col: number];

const fourMoveSchema = z.object({ kind: z.literal('drop'), col: z.int().min(0).max(COLUMNS - 1) });

export const emptyBoard = (): Board => Array.from({ length: ROWS }, () => Array<Disc>(COLUMNS).fill(0));

/** The row a disc would land in, or -1 when the column is full. */
export function landingRow(board: Board, col: number): number {
  for (let row = ROWS - 1; row >= 0; row--) if (board[row]![col] === 0) return row;
  return -1;
}

const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]] as const;

/** Every cell of the lines of four or more that run through this one, or `null`. */
export function winningCells(board: Board, row: number, col: number): Cell[] | null {
  const disc = board[row]![col];
  if (!disc) return null;
  const cells = new Map<string, Cell>();
  for (const [dr, dc] of DIRECTIONS) {
    const line: Cell[] = [[row, col]];
    for (const sign of [1, -1]) {
      for (let r = row + dr * sign, c = col + dc * sign; board[r]?.[c] === disc; r += dr * sign, c += dc * sign) {
        line.push([r, c]);
      }
    }
    if (line.length >= 4) for (const cell of line) cells.set(cell.join(), cell);
  }
  return cells.size > 0 ? [...cells.values()] : null;
}

const CENTER_FIRST = [3, 2, 4, 1, 5, 0, 6] as const;

export function chooseBotColumn(board: Board, me: 1 | 2, depth: number): number {
  const grid = board.map((row) => [...row]);
  let best = -Infinity;
  let choices: number[] = [];
  for (const col of CENTER_FIRST) {
    const row = landingRow(grid, col);
    if (row < 0) continue;
    grid[row]![col] = me;
    const value = winningCells(grid, row, col) ? 1000 : -search(grid, me === 1 ? 2 : 1, depth - 1, -Infinity, Infinity);
    grid[row]![col] = 0;
    if (value > best) [best, choices] = [value, []];
    if (value === best) choices.push(col);
  }
  // Equal moves lean towards the middle, but not always, so games differ.
  return choices[Math.floor(Math.random() ** 2 * choices.length)]!;
}

/** Negamax with alpha-beta pruning. A quicker win is worth more. */
function search(board: Board, me: 1 | 2, depth: number, alpha: number, beta: number): number {
  if (depth <= 0) return 0;
  let best = -Infinity;
  for (const col of CENTER_FIRST) {
    const row = landingRow(board, col);
    if (row < 0) continue;
    board[row]![col] = me;
    const value = winningCells(board, row, col)
      ? 100 + depth
      : -search(board, me === 1 ? 2 : 1, depth - 1, -beta, -alpha);
    board[row]![col] = 0;
    best = Math.max(best, value);
    alpha = Math.max(alpha, value);
    if (alpha >= beta) break;
  }
  return best === -Infinity ? 0 : best;
}

export class FourInARow implements Game {
  result: Game['result'] = null;
  deadline: number | null = null;
  readonly #board = emptyBoard();
  /** The first player has disc 1. */
  readonly #order: string[];
  #turn = 0;
  #lastMove: Cell | null = null;
  #winning: Cell[] | null = null;

  constructor(
    seats: Seat[],
    private readonly ageTier: AgeTier,
    now: number,
  ) {
    this.#order = shuffled(seats.map((seat) => seat.id));
    this.#planBotMove(now);
  }

  get turnPlayerId(): string | null {
    return this.result ? null : this.#order[this.#turn]!;
  }

  move(playerId: string, input: Record<string, unknown>, now: number): void {
    const { col } = parseMove(fourMoveSchema, input);
    if (playerId !== this.turnPlayerId) throw illegal('not_your_turn', 'It is not your turn yet');
    this.#drop(col, now);
  }

  timeout(now: number): void {
    if (this.turnPlayerId !== BOT_ID) return;
    this.#drop(chooseBotColumn(this.#board, this.#disc(), BOT_DEPTH[this.ageTier]), now);
  }

  remove(playerId: string): void {
    this.deadline = null;
    this.result ??= { winnerId: this.#order.find((id) => id !== playerId) ?? null };
  }

  view(): Record<string, unknown> {
    return {
      phase: 'turns',
      board: this.#board,
      discs: Object.fromEntries(this.#order.map((id, index) => [id, index + 1])),
      lastMove: this.#lastMove,
      winningCells: this.#winning,
    };
  }

  #disc(): 1 | 2 {
    return this.#turn === 0 ? 1 : 2;
  }

  #drop(col: number, now: number): void {
    const row = landingRow(this.#board, col);
    if (row < 0) throw illegal('column_full', 'That column is full');
    this.#board[row]![col] = this.#disc();
    this.#lastMove = [row, col];
    this.#winning = winningCells(this.#board, row, col);
    if (this.#winning) this.result = { winnerId: this.#order[this.#turn]! };
    else if (this.#board[0]!.every((disc) => disc !== 0)) this.result = { winnerId: null };
    else this.#turn = 1 - this.#turn;
    this.#planBotMove(now);
  }

  #planBotMove(now: number): void {
    this.deadline = this.turnPlayerId === BOT_ID ? now + BOT_DELAY_MS : null;
  }
}
