import type {
  SessionClientMessage,
  SessionServerMessage,
  SessionStatus,
  Wing,
} from '@kidnet/shared';

export type ConnectionState = 'connecting' | 'open' | 'closed';

type MessageOf<T extends SessionServerMessage['type']> = Extract<SessionServerMessage, { type: T }>;
type Handler<T> = (value: T) => void;

export type SaveGraceCallback = () => void | Promise<void>;

const DEFAULT_ACTIVITY_THROTTLE_MS = 5_000;

export interface HostClientOptions {
  /** Defaults to `/ws/session` on the current host. */
  url?: string;
  /** Injectable for tests. */
  createSocket?: (url: string) => WebSocket;
  /** Delay before reconnecting after a dropped connection. */
  reconnectDelayMs?: number;
  /** Minimum interval between outbound `{ type: 'activity' }` frames. Defaults to 5000 ms. */
  activityThrottleMs?: number;
  /** Injectable clock for deterministic activity throttling tests. */
  now?: () => number;
  /** Receives errors thrown by handlers, so one bad handler cannot block a save. */
  onHandlerError?: (error: unknown) => void;
}

function defaultUrl(): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}/ws/session`;
}

function parseMessage(data: unknown): SessionServerMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const value: unknown = JSON.parse(data);
    // The server is same-origin and typed, so a tag check keeps the SDK free of a validator.
    if (typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string') {
      return value as SessionServerMessage;
    }
  } catch {
    // Not JSON: ignore.
  }
  return null;
}

/** Typed client for KidNet-Pi session state, used by mini-sites, studios and the portal. */
export class KidnetHostClient {
  readonly #options: HostClientOptions;
  readonly #handlers = new Map<string, Set<Handler<never>>>();
  readonly #connectionHandlers = new Set<Handler<ConnectionState>>();
  readonly #saveCallbacks = new Set<SaveGraceCallback>();
  #socket: WebSocket | null = null;
  #reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  #heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  #location: { wing: Wing | null; itemId: string | null } = { wing: null, itemId: null };
  #active = false;
  #lastActivitySentAt: number | null = null;
  #inGrace = false;
  #state: ConnectionState = 'closed';
  #status: SessionStatus | null = null;

  constructor(options: HostClientOptions = {}) {
    this.#options = options;
  }

  get connectionState(): ConnectionState {
    return this.#state;
  }

  /** Last status announced by the server, or `null` before the first `state_change`. */
  get status(): SessionStatus | null {
    return this.#status;
  }

  connect(): void {
    if (this.#socket) return;
    clearTimeout(this.#reconnectTimer);
    this.#setState('connecting');
    const url = this.#options.url ?? defaultUrl();
    const socket = this.#options.createSocket?.(url) ?? new WebSocket(url);
    this.#socket = socket;
    socket.addEventListener('open', () => {
      if (this.#socket === socket) this.#setState('open');
    });
    socket.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (this.#socket !== socket) return;
      const message = parseMessage(event.data);
      if (message) this.dispatch(message);
    });
    // Browsers always fire "close" after "error", so one handler covers both.
    socket.addEventListener('close', () => {
      if (this.#socket !== socket) return;
      this.#teardown();
      this.#reconnectTimer = setTimeout(() => this.connect(), this.#options.reconnectDelayMs ?? 2000);
    });
  }

  close(): void {
    const socket = this.#socket;
    this.#teardown();
    socket?.close();
  }

  /** Subscribe to one server message type. Returns an unsubscribe function. */
  on<T extends SessionServerMessage['type']>(type: T, handler: Handler<MessageOf<T>>): () => void {
    let set = this.#handlers.get(type);
    if (!set) this.#handlers.set(type, (set = new Set()));
    set.add(handler as Handler<never>);
    return () => set.delete(handler as Handler<never>);
  }

  onConnectionChange(handler: Handler<ConnectionState>): () => void {
    this.#connectionHandlers.add(handler);
    return () => this.#connectionHandlers.delete(handler);
  }

  /**
   * Register an auto-save for the Create Wing's 2-minute grace window. Runs once
   * per window, however many times the server repeats the `grace_2m` notice.
   */
  onSaveGrace(callback: SaveGraceCallback): () => void {
    this.#saveCallbacks.add(callback);
    return () => this.#saveCallbacks.delete(callback);
  }

  /** Report where the child is; included in every heartbeat. */
  setLocation(wing: Wing | null, itemId: string | null = null): void {
    this.#location = { wing, itemId };
  }

  /**
   * Report a real interaction (pointer, touch, key or media). Always marks the session
   * active immediately for the next heartbeat; outbound `{ type: 'activity' }` frames
   * are throttled by `activityThrottleMs` (default 5s) to prevent WebSocket floods.
   */
  reportActivity(): boolean {
    this.#active = true;
    const throttleMs = this.#options.activityThrottleMs ?? DEFAULT_ACTIVITY_THROTTLE_MS;
    const now = (this.#options.now ?? Date.now)();
    if (this.#lastActivitySentAt !== null && now - this.#lastActivitySentAt < throttleMs) {
      return false;
    }
    const sent = this.send({ type: 'activity' });
    if (sent) this.#lastActivitySentAt = now;
    return sent;
  }

  /** Returns `false` when the socket is not open; messages are never queued. */
  send(message: SessionClientMessage): boolean {
    if (this.#state !== 'open' || !this.#socket) return false;
    this.#socket.send(JSON.stringify(message));
    return true;
  }

  /** Deliver a server message to subscribers. Public so hosts and tests can inject messages. */
  dispatch(message: SessionServerMessage): void {
    if (message.type === 'welcome') this.#startHeartbeat(message.heartbeatIntervalMs);
    if (message.type === 'state_change') {
      this.#status = message.status;
      this.#inGrace = false;
    }
    for (const handler of this.#handlers.get(message.type) ?? []) {
      this.#run(() => (handler as Handler<SessionServerMessage>)(message));
    }
    if (message.type === 'wind_down') {
      const graceStarted = message.level === 'grace_2m' && !this.#inGrace;
      this.#inGrace = message.level === 'grace_2m';
      if (graceStarted) for (const callback of this.#saveCallbacks) this.#run(callback);
    }
  }

  #run(callback: () => void | Promise<void>): void {
    const report = this.#options.onHandlerError ?? ((error: unknown) => console.error(error));
    try {
      Promise.resolve(callback()).catch(report);
    } catch (error) {
      report(error);
    }
  }

  #startHeartbeat(intervalMs: number): void {
    clearInterval(this.#heartbeatTimer);
    this.#heartbeatTimer = setInterval(() => {
      this.send({ type: 'heartbeat', ...this.#location, active: this.#active });
      this.#active = false;
    }, intervalMs);
  }

  #teardown(): void {
    clearTimeout(this.#reconnectTimer);
    this.#reconnectTimer = undefined;
    clearInterval(this.#heartbeatTimer);
    this.#heartbeatTimer = undefined;
    this.#lastActivitySentAt = null;
    this.#socket = null;
    this.#setState('closed');
  }

  #setState(state: ConnectionState): void {
    if (this.#state === state) return;
    this.#state = state;
    for (const handler of this.#connectionHandlers) this.#run(() => handler(state));
  }
}
