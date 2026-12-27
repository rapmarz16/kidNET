import { randomInt } from 'node:crypto';
import type { AgeTier, ArcadeServerMessage } from '@kidnet/shared';
import { monotonicNow } from '../clock.js';
import { ApiError } from '../errors.js';
import { BOT_ID, GAMES, type Game, type GameInfo, type GameKind } from './games.js';

/** No vowels, so a code never spells a word, and no characters that look alike. */
const CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789';
const CODE_LENGTH = 4;
const MAX_ROOMS = 20;
/** How long a new room waits for its creator to connect. */
const UNUSED_ROOM_MS = 60_000;
/** Nobody has done anything in this long. */
const STALE_ROOM_MS = 30 * 60_000;
const SWEEP_MS = 30_000;
/** Time to come back to a running match after losing the connection. */
const RECONNECT_MS = 30_000;

export interface RoomChild {
  id: string;
  name: string;
  ageTier: AgeTier;
}

/** One open page. A child may have the same room open on two devices. */
export interface RoomConnection {
  readonly child: RoomChild;
  send(message: ArcadeServerMessage): void;
  close(code: number, reason: string): void;
}

export interface RoomSummary {
  roomId: string;
  game: GameKind;
  title: string;
  hostName: string;
  status: 'open' | 'in_progress';
  playerCount: number;
  maxPlayers: number;
}

interface Player {
  id: string;
  name: string;
  /** `null` for the bot. */
  ageTier: AgeTier | null;
  ready: boolean;
  /** Set while a child who lost their connection may still come back. */
  awayTimer: NodeJS.Timeout | null;
}

const refuse = (code: string, message: string) => new ApiError(409, code, message);

/** One table: who is sitting at it, and the match they are playing. */
export class Room {
  readonly info: GameInfo;
  readonly createdAt = monotonicNow();
  #lastUsedAt = monotonicNow();
  readonly #connections = new Map<RoomConnection, { joined: boolean }>();
  readonly #players = new Map<string, Player>();
  #hostId: string;
  #hostName: string;
  #phase: 'lobby' | 'playing' | 'finished' = 'lobby';
  #game: Game | null = null;
  #matchNumber = 0;
  #timer: NodeJS.Timeout | undefined;
  #isClosed = false;

  constructor(
    readonly id: string,
    readonly kind: GameKind,
    host: RoomChild,
    private readonly onEmpty: (room: Room) => void,
    private readonly onError: (error: unknown) => void,
  ) {
    this.info = GAMES[kind];
    this.#hostId = host.id;
    this.#hostName = host.name;
  }

  get isEmpty(): boolean {
    return this.#connections.size === 0;
  }

  get hostId(): string {
    return this.#hostId;
  }

  isUnused(now: number): boolean {
    return this.isEmpty ? now - this.createdAt > UNUSED_ROOM_MS : now - this.#lastUsedAt > STALE_ROOM_MS;
  }

  touch(): void {
    this.#lastUsedAt = monotonicNow();
  }

  summary(): RoomSummary {
    return {
      roomId: this.id,
      game: this.kind,
      title: this.info.title,
      hostName: this.#hostName,
      status: this.#phase === 'playing' ? 'in_progress' : 'open',
      playerCount: this.#players.size,
      maxPlayers: this.info.maxPlayers,
    };
  }

  // --- People ----------------------------------------------------------------------

  connect(connection: RoomConnection): void {
    this.#connections.set(connection, { joined: false });
    this.#sendState(connection);
  }

  /** The page closed. In a match the child keeps their seat for a moment. */
  disconnect(connection: RoomConnection): void {
    const link = this.#connections.get(connection);
    if (!link) return;
    this.#connections.delete(connection);
    if (this.isEmpty) return this.onEmpty(this);
    const player = this.#players.get(connection.child.id);
    if (!link.joined || !player || this.#isConnected(player.id)) return;
    if (this.#phase !== 'playing') return this.#removePlayer(player);
    player.awayTimer = setTimeout(() => this.#guard(() => this.#removePlayer(player)), RECONNECT_MS);
    this.#broadcastState();
  }

  join(connection: RoomConnection): void {
    const { child } = connection;
    const link = this.#connections.get(connection)!;
    let player = this.#players.get(child.id);
    if (player) {
      if (player.awayTimer) clearTimeout(player.awayTimer);
      player.awayTimer = null;
    } else {
      if (this.#phase === 'playing') throw refuse('game_in_progress', 'They have started. Try again after this game');
      const bot = this.#players.get(BOT_ID);
      if (this.#players.size >= this.info.maxPlayers) {
        // A real person always gets the bot's chair.
        if (!bot) throw refuse('room_full', 'This room is full');
        this.#removePlayer(bot);
      }
      player = { id: child.id, name: child.name, ageTier: child.ageTier, ready: false, awayTimer: null };
      this.#players.set(player.id, player);
      this.#keepHost();
      this.#broadcast({ type: 'join', player: publicPlayer(player) });
    }
    link.joined = true;
    this.#broadcastState();
  }

  leave(connection: RoomConnection): void {
    const player = this.#players.get(connection.child.id);
    const wasJoined = this.#connections.get(connection)?.joined;
    this.#connections.delete(connection);
    connection.close(1000, 'left');
    if (this.isEmpty) return this.onEmpty(this);
    if (player && wasJoined && !this.#isConnected(player.id)) this.#removePlayer(player);
  }

  // --- Playing -----------------------------------------------------------------------

  setReady(connection: RoomConnection, ready: boolean): void {
    const player = this.#playerOf(connection);
    if (this.#phase === 'playing') throw refuse('game_in_progress', 'The game has already started');
    player.ready = ready;
    this.#broadcast({ type: 'ready', playerId: player.id, ready });
    this.#broadcastState();
  }

  start(connection: RoomConnection): void {
    const player = this.#playerOf(connection);
    if (this.#phase === 'playing') throw refuse('game_in_progress', 'The game has already started');
    if (player.id !== this.#hostId) throw refuse('host_only', `Only ${this.#hostName} can start the game`);
    if (this.#players.size < this.info.minPlayers) {
      throw refuse('not_enough_players', `This game needs ${this.info.minPlayers} players`);
    }
    player.ready = true;
    if ([...this.#players.values()].some((other) => !other.ready)) {
      throw refuse('not_ready', 'Not everybody is ready yet');
    }
    const seats = [...this.#players.values()].map(({ id, name }) => ({ id, name }));
    this.#game = this.info.create(seats, this.#ageTier(), monotonicNow());
    this.#matchNumber += 1;
    this.#phase = 'playing';
    this.#broadcast({ type: 'start', players: this.#publicPlayers() });
    this.#afterChange();
  }

  move(connection: RoomConnection, move: Record<string, unknown>): void {
    const player = this.#playerOf(connection);
    if (move.kind === 'add_bot') return this.#addBot(player);
    if (this.#phase !== 'playing') throw refuse('not_started', 'The game has not started');
    const effect = this.#game!.move(player.id, move, monotonicNow());
    if (!effect) return this.#afterChange();
    // The rest of the state has not changed, so only the small part is sent.
    this.#broadcast({
      type: 'state',
      players: this.#publicPlayers(),
      turnPlayerId: this.#game!.turnPlayerId,
      state: { game: this.kind, ...effect.patch },
    });
  }

  /** Ends the room for everyone still connected. */
  close(code: number, reason: string): void {
    if (this.#isClosed) return;
    this.#isClosed = true;
    clearTimeout(this.#timer);
    for (const player of this.#players.values()) if (player.awayTimer) clearTimeout(player.awayTimer);
    const connections = [...this.#connections.keys()];
    this.#connections.clear();
    for (const connection of connections) connection.close(code, reason);
  }

  // --- Internals ---------------------------------------------------------------------

  #addBot(player: Player): void {
    if (!this.info.hasBot) throw refuse('no_bot', 'This game has no robot player');
    if (this.#phase === 'playing') throw refuse('game_in_progress', 'The game has already started');
    if (player.id !== this.#hostId) throw refuse('host_only', `Only ${this.#hostName} can invite the robot`);
    if (this.#players.size >= this.info.maxPlayers) throw refuse('room_full', 'This room is full');
    const bot: Player = { id: BOT_ID, name: 'Robo', ageTier: null, ready: true, awayTimer: null };
    this.#players.set(bot.id, bot);
    this.#broadcast({ type: 'join', player: publicPlayer(bot) });
    this.#broadcastState();
  }

  #playerOf(connection: RoomConnection): Player {
    const player = this.#connections.get(connection)?.joined && this.#players.get(connection.child.id);
    if (!player) throw refuse('not_joined', 'Join the room first');
    return player;
  }

  #removePlayer(player: Player): void {
    if (player.awayTimer) clearTimeout(player.awayTimer);
    this.#players.delete(player.id);
    this.#keepHost();
    this.#broadcast({ type: 'leave', playerId: player.id });
    if (this.#phase === 'playing') {
      this.#game!.remove(player.id, monotonicNow());
      this.#afterChange();
    } else {
      this.#broadcastState();
    }
  }

  /** Passes the host's job on when the host has gone. The bot cannot do it. */
  #keepHost(): void {
    if (this.#players.has(this.#hostId)) return;
    const next = [...this.#players.values()].find((player) => player.id !== BOT_ID);
    if (next) [this.#hostId, this.#hostName] = [next.id, next.name];
  }

  /** Words and questions suit the youngest child at the table. */
  #ageTier(): AgeTier {
    const tiers = [...this.#players.values()].flatMap(({ ageTier }) => ageTier ?? []);
    return tiers.reduce((a, b) => (a < b ? a : b));
  }

  #afterChange(): void {
    clearTimeout(this.#timer);
    const { deadline, result } = this.#game!;
    if (result) {
      this.#phase = 'finished';
      for (const player of this.#players.values()) player.ready = player.id === BOT_ID;
      this.#broadcast({ type: 'finish', winnerId: result.winnerId });
    } else if (deadline !== null) {
      this.#timer = setTimeout(
        () => this.#guard(() => {
          this.#game!.timeout(monotonicNow());
          this.#afterChange();
        }),
        Math.max(0, Math.ceil(deadline - monotonicNow())),
      );
    }
    this.#broadcastState();
  }

  /** Timers run outside any request, where an uncaught error would stop the whole server. */
  #guard(action: () => void): void {
    if (this.#isClosed) return;
    try {
      action();
    } catch (error) {
      this.onError(error);
    }
  }

  #isConnected(playerId: string): boolean {
    return [...this.#connections].some(([connection, link]) => link.joined && connection.child.id === playerId);
  }

  #publicPlayers() {
    return [...this.#players.values()].map(publicPlayer);
  }

  #broadcast(message: ArcadeServerMessage): void {
    for (const connection of this.#connections.keys()) connection.send(message);
  }

  #broadcastState(): void {
    for (const connection of this.#connections.keys()) this.#sendState(connection);
  }

  #sendState(connection: RoomConnection): void {
    const viewer = this.#connections.get(connection)?.joined ? connection.child.id : null;
    connection.send({
      type: 'state',
      players: this.#publicPlayers(),
      turnPlayerId: this.#game?.turnPlayerId ?? null,
      state: {
        game: this.kind,
        status: this.#phase,
        youId: viewer,
        hostId: this.#hostId,
        minPlayers: this.info.minPlayers,
        maxPlayers: this.info.maxPlayers,
        awayIds: [...this.#players.values()].filter((player) => player.awayTimer).map((player) => player.id),
        matchNumber: this.#matchNumber,
        winnerId: this.#game?.result?.winnerId ?? null,
        match: this.#game?.view(viewer, monotonicNow()) ?? null,
      },
    });
  }
}

const publicPlayer = ({ id, name, ready }: Player) => ({ id, name, ready });

/** Every open table in the house. Rooms live in memory only, and end with the server. */
export class RoomManager {
  readonly #rooms = new Map<string, Room>();
  readonly #sweeper: NodeJS.Timeout;
  #isClosed = false;

  constructor(private readonly onError: (error: unknown) => void) {
    this.#sweeper = setInterval(() => this.sweep(), SWEEP_MS);
    this.#sweeper.unref();
  }

  list(): RoomSummary[] {
    return [...this.#rooms.values()].map((room) => room.summary());
  }

  find(id: string): Room | null {
    return this.#rooms.get(id.toUpperCase()) ?? null;
  }

  create(kind: GameKind, host: RoomChild): Room {
    if (this.#isClosed) throw new ApiError(503, 'closing', 'KidNet is restarting');
    // A child who taps "New room" again has given up on the last one.
    for (const room of this.#rooms.values()) if (room.hostId === host.id && room.isEmpty) this.#remove(room);
    if (this.#rooms.size >= MAX_ROOMS) throw refuse('too_many_rooms', 'Every table is taken. Join one instead');
    const room = new Room(this.#newCode(), kind, host, (empty) => this.#remove(empty), this.onError);
    this.#rooms.set(room.id, room);
    return room;
  }

  sweep(now = monotonicNow()): void {
    for (const room of this.#rooms.values()) if (room.isUnused(now)) this.#remove(room);
  }

  close(): void {
    this.#isClosed = true;
    clearInterval(this.#sweeper);
    for (const room of this.#rooms.values()) this.#remove(room, 1001);
  }

  #remove(room: Room, code = 1000): void {
    this.#rooms.delete(room.id);
    room.close(code, 'room_closed');
  }

  #newCode(): string {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
      if (!this.#rooms.has(code)) return code;
    }
  }
}
