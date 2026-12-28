import { KidnetHostClient, type ConnectionState } from '@kidnet/content-sdk';
import type {
  ChildSession,
  ClockSnapshot,
  FamilyBoard,
  Health,
  SessionStatus,
  WindDownLevel,
  Wing,
} from '@kidnet/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiFailure, SIGNED_OUT_EVENT, api, messageOf, statusOf } from './api.js';
import type { WingRemaining } from './lib/session-view.js';
import { serverNow } from './lib/time.js';

const HEALTH_POLL_MS = 5000;
const ME_POLL_MS = 60_000;
/** Close code the server sends when a session ends while its page is open. */
const SESSION_ENDED_CODE = 4401;

export interface Loadable<T> {
  data: T | null;
  error: string | null;
  /** Resolves once the new data, or an error, is in place. Never rejects. */
  refresh: () => Promise<void>;
}

/** Loads on mount, whenever `load` changes, and every `pollMs`. Old data stays while reloading. */
export function useLoadable<T>(
  load: (signal?: AbortSignal) => Promise<T>,
  pollMs?: number,
): Loadable<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = ++requestIdRef.current;

    await load(controller.signal).then(
      (value) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setData(value);
        setError(null);
      },
      (reason: unknown) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setError(messageOf(reason));
      },
    );
  }, [load]);

  useEffect(() => {
    void refresh();
    const timer = pollMs === undefined ? undefined : setInterval(() => void refresh(), pollMs);
    return () => {
      if (timer !== undefined) clearInterval(timer);
      requestIdRef.current += 1;
      controllerRef.current?.abort();
    };
  }, [refresh, pollMs]);

  return { data, error, refresh };
}

export interface HealthReading extends Health {
  /** KidNet's clock minus this device's clock, when the reading arrived. */
  driftMs: number;
}

const loadHealth = async (signal?: AbortSignal): Promise<HealthReading> => {
  const health = await api.health(signal);
  return { ...health, driftMs: Date.parse(health.clockIso) - Date.now() };
};

export const useHealth = (): Loadable<HealthReading> => useLoadable(loadHealth, HEALTH_POLL_MS);
export const useCapport = () => useLoadable(api.capport);

// --- Who is signed in ------------------------------------------------------------

export type Identity =
  | { role: 'loading' | 'guest' | 'caregiver' }
  | { role: 'child'; me: ChildSession };

export interface Auth {
  identity: Identity;
  /** Changes with every sign-in or sign-out, so that live connections restart with the new cookie. */
  epoch: number;
  signedIn: (identity: Identity) => void;
  signOut: () => Promise<void>;
  /** Asks the server who is signed in. */
  refresh: () => Promise<void>;
  /** Runs a multi-step sign-in without the page reacting to the steps in between. */
  hold: (work: () => Promise<void>) => Promise<void>;
}

async function readIdentity(): Promise<Identity> {
  try {
    return { role: 'child', me: await api.me() };
  } catch (error) {
    const status = statusOf(error);
    // Only a signed-in caregiver is told that this route is for children.
    if (status === 403) return { role: 'caregiver' };
    if (status === 401) return { role: 'guest' };
    throw error;
  }
}

const identityKey = (identity: Identity) =>
  identity.role === 'child' ? `child:${identity.me.profile.id}` : identity.role;

export function useAuth(): Auth {
  const [state, setState] = useState<{ identity: Identity; epoch: number }>({
    identity: { role: 'loading' },
    epoch: 0,
  });
  const requestRef = useRef(0);
  const heldRef = useRef(false);

  const signedIn = useCallback((identity: Identity) => {
    requestRef.current += 1;
    setState(({ epoch }) => ({ identity, epoch: epoch + 1 }));
  }, []);

  const refresh = useCallback(async () => {
    if (heldRef.current) return;
    const requestId = ++requestRef.current;
    const identity = await readIdentity().catch(() => null);
    if (identity === null || requestId !== requestRef.current || heldRef.current) return;
    setState((previous) => ({
      identity,
      epoch: previous.epoch + Number(identityKey(previous.identity) !== identityKey(identity)),
    }));
  }, []);

  const signOut = useCallback(async () => {
    await api.logout();
    signedIn({ role: 'guest' });
  }, [signedIn]);

  const hold = useCallback(
    async (work: () => Promise<void>) => {
      heldRef.current = true;
      requestRef.current += 1;
      try {
        await work();
      } finally {
        heldRef.current = false;
      }
    },
    [],
  );

  // Retries until the first answer arrives, then keeps the child's rules current.
  const { role } = state.identity;
  useEffect(() => {
    // The request itself resolves later, so this never renders in a loop.
    if (role === 'loading') void refresh();
    if (role !== 'loading' && role !== 'child') return;
    const timer = setInterval(() => void refresh(), role === 'loading' ? 2000 : ME_POLL_MS);
    return () => clearInterval(timer);
  }, [role, refresh]);

  useEffect(() => {
    const onSignedOut = () => void refresh();
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut);
  }, [refresh]);

  return useMemo(
    () => ({ ...state, signedIn, signOut, refresh, hold }),
    [state, signedIn, signOut, refresh, hold],
  );
}

// --- Live session ------------------------------------------------------------------

export interface SessionReadout {
  connection: ConnectionState;
  clock: ClockSnapshot | null;
  /** This device's time when `clock` arrived. */
  clockReceivedAt: number;
  remainingTotal: number | null;
  wingRemaining: WingRemaining;
  windDown: WindDownLevel | null;
  status: SessionStatus | null;
  saveGraceCount: number;
  board: FamilyBoard | null;
}

const NO_SESSION: SessionReadout = {
  connection: 'connecting',
  clock: null,
  clockReceivedAt: 0,
  remainingTotal: null,
  wingRemaining: {},
  windDown: null,
  status: null,
  saveGraceCount: 0,
  board: null,
};

interface LiveSessionOptions {
  /** Restarts the connection when it changes. */
  epoch: number;
  /** Stays disconnected until it is known who is signed in. */
  enabled: boolean;
  /** Reported to the server so time counts in the right wing. */
  wing: Wing | null;
  /** Reported alongside `wing` when an in-portal activity such as a story is open. */
  itemId?: string | null;
  onSessionEnded: () => void;
  /** The child's status changed, so details such as the next opening time are out of date. */
  onStateChange: () => void;
}

export interface LiveSession extends SessionReadout {
  /** Tells the server which activity is opening, just before the page leaves for it. */
  reportLaunch: (wing: Wing, itemId: string) => void;
}

export function useLiveSession(options: LiveSessionOptions): LiveSession {
  const { epoch, enabled, wing, itemId = null } = options;
  const [readout, setReadout] = useState(NO_SESSION);
  const [readoutEpoch, setReadoutEpoch] = useState(epoch);
  const clientRef = useRef<KidnetHostClient | null>(null);
  const locationRef = useRef<{ wing: Wing | null; itemId: string | null }>({ wing, itemId });
  const optionsRef = useRef(options);

  // A new person's page must never show the previous person's time.
  if (readoutEpoch !== epoch) {
    setReadoutEpoch(epoch);
    setReadout(NO_SESSION);
  }

  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    if (!enabled) return;
    const client = new KidnetHostClient({
      createSocket: (url) => {
        const socket = new WebSocket(url);
        socket.addEventListener('close', (event) => {
          if (event.code === SESSION_ENDED_CODE && clientRef.current === client) {
            optionsRef.current.onSessionEnded();
          }
        });
        return socket;
      },
    });
    clientRef.current = client;
    client.setLocation(locationRef.current.wing, locationRef.current.itemId);
    const update = (change: Partial<SessionReadout>) => {
      if (clientRef.current === client) setReadout((previous) => ({ ...previous, ...change }));
    };
    const setClock = ({ clock }: { clock: ClockSnapshot }) =>
      update({ clock, clockReceivedAt: Date.now() });

    client.onConnectionChange((connection) => update({ connection }));
    client.on('welcome', (message) => {
      setClock(message);
      // Heartbeats are 15 s apart, so say where the child is without waiting for the first one.
      client.send({
        type: 'heartbeat',
        wing: locationRef.current.wing,
        itemId: locationRef.current.itemId,
        active: true,
      });
    });
    client.on('clock_tick', setClock);
    client.on('quota_tick', ({ remainingTotal, wingRemaining }) => update({ remainingTotal, wingRemaining }));
    client.on('wind_down', ({ level }) => {
      update({ windDown: level });
      if (level === 'grace_2m') optionsRef.current.onStateChange();
    });
    client.on('state_change', ({ status }) => {
      update({ status, windDown: null });
      optionsRef.current.onStateChange();
    });
    client.on('parent_board_update', ({ board }) => update({ board }));
    client.onSaveGrace(() =>
      setReadout((previous) => ({ ...previous, saveGraceCount: previous.saveGraceCount + 1 })),
    );
    client.connect();

    const reportActivity = () => client.reportActivity();
    window.addEventListener('pointerdown', reportActivity);
    window.addEventListener('keydown', reportActivity);
    window.addEventListener('wheel', reportActivity, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', reportActivity);
      window.removeEventListener('keydown', reportActivity);
      window.removeEventListener('wheel', reportActivity);
      if (clientRef.current === client) clientRef.current = null;
      // Browsers log a warning when a socket is closed while it is still opening.
      // Handle both 'open' and 'closed' so a failed handshake cannot schedule a leaked reconnect.
      if (client.connectionState !== 'connecting') {
        client.close();
      } else {
        const stop = client.onConnectionChange((state) => {
          if (state === 'open' || state === 'closed') {
            stop();
            client.close();
          }
        });
      }
    };
  }, [epoch, enabled]);

  useEffect(() => {
    if (locationRef.current.wing === wing && locationRef.current.itemId === itemId) return;
    locationRef.current = { wing, itemId };
    clientRef.current?.setLocation(wing, itemId);
    clientRef.current?.send({ type: 'heartbeat', wing, itemId, active: true });
  }, [wing, itemId]);

  const reportLaunch = useCallback((itemWing: Wing, itemId: string) => {
    clientRef.current?.send({ type: 'heartbeat', wing: itemWing, itemId, active: true });
  }, []);

  return { ...readout, reportLaunch };
}

// --- Small helpers -------------------------------------------------------------------

/**
 * Calls `refresh` every `intervalMs`, but only after someone has touched the page since the last
 * call. Every `/api/admin` request restarts the caregiver's idle limit, so plain polling would keep
 * a forgotten dashboard unlocked for good.
 */
export function useRefreshWhileInUse(refresh: () => unknown, intervalMs: number, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    let inUse = false;
    const noteUse = () => {
      inUse = true;
    };
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const event of events) window.addEventListener(event, noteUse, { passive: true });
    const timer = setInterval(() => {
      if (!inUse) return;
      inUse = false;
      void refresh();
    }, intervalMs);
    return () => {
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, noteUse);
    };
  }, [refresh, intervalMs, enabled]);
}

/** This device's time, refreshed every `intervalMs` while `running`. */
export function useNow(running = true, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [running, intervalMs]);
  return now;
}

/** `value`, once it has stopped changing for `delayMs`. */
export function useDebounced<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/** KidNet's time now, which also follows the simulator's clock. */
export function kidnetNow(session: Pick<SessionReadout, 'clock' | 'clockReceivedAt'>, now: number): number {
  return session.clock ? serverNow(session.clock, session.clockReceivedAt, now) : now;
}

export interface Submission {
  busy: boolean;
  error: string | null;
  /** Seconds until another try is allowed, or `0`. */
  lockedFor: number;
  /** Resolves to `true` when `work` finished without an error. */
  run: (work: () => Promise<unknown>) => Promise<boolean>;
  setError: (error: string | null) => void;
}

/** State for one form: busy flag, error text and the lockout countdown after too many tries. */
export function useSubmission(): Submission {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lock, setLock] = useState<{ until: number; seconds: number } | null>(null);
  const now = useNow(lock !== null, 250);
  // `now` is stale until its first tick, so the server's own figure is the upper limit.
  const lockedFor = lock ? Math.max(0, Math.min(lock.seconds, Math.ceil((lock.until - now) / 1000))) : 0;
  if (lock && lockedFor === 0) {
    setLock(null);
    setError(null);
  }

  const run = useCallback(async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (reason) {
      if (reason instanceof ApiFailure && reason.status === 429) {
        const seconds = reason.retryAfterSeconds ?? 60;
        setLock({ until: Date.now() + seconds * 1000, seconds });
      }
      setError(messageOf(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, error, lockedFor, run, setError };
}
