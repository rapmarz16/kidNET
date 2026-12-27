import { KidnetHostClient, type ConnectionState } from '@kidnet/content-sdk';
import type {
  CapportStatus,
  ClockSnapshot,
  Health,
  SessionStatus,
  WindDownLevel,
} from '@kidnet/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, messageOf } from './api.js';

const HEALTH_POLL_MS = 5000;

export interface Loadable<T> {
  data: T | null;
  error: string | null;
  refresh: () => void;
}

function useLoadable<T>(
  load: (signal?: AbortSignal) => Promise<T>,
  pollMs?: number,
): Loadable<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = ++requestIdRef.current;

    load(controller.signal).then(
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
    refresh();
    const timer = pollMs === undefined ? undefined : setInterval(refresh, pollMs);
    return () => {
      if (timer !== undefined) clearInterval(timer);
      requestIdRef.current += 1;
      controllerRef.current?.abort();
    };
  }, [refresh, pollMs]);

  return { data, error, refresh };
}

export const useHealth = (): Loadable<Health> => useLoadable(api.health, HEALTH_POLL_MS);
export const useCapport = (): Loadable<CapportStatus> => useLoadable(api.capport);

export interface SessionReadout {
  connection: ConnectionState;
  clock: ClockSnapshot | null;
  remainingTotal: number | null;
  windDown: WindDownLevel | null;
  status: SessionStatus | null;
  saveGraceCount: number;
}

export function useSession(): SessionReadout {
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [clock, setClock] = useState<ClockSnapshot | null>(null);
  const [remainingTotal, setRemainingTotal] = useState<number | null>(null);
  const [windDown, setWindDown] = useState<WindDownLevel | null>(null);
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [saveGraceCount, setSaveGraceCount] = useState(0);

  useEffect(() => {
    const client = new KidnetHostClient();
    client.onConnectionChange(setConnection);
    client.on('welcome', (message) => setClock(message.clock));
    client.on('clock_tick', (message) => setClock(message.clock));
    client.on('quota_tick', (message) => {
      setRemainingTotal(message.remainingTotal);
      if (message.remainingTotal === null || message.remainingTotal > 600) {
        setWindDown(null);
      }
    });
    client.on('wind_down', (message) => setWindDown(message.level));
    client.on('state_change', (message) => {
      setStatus(message.status);
      setWindDown(null);
    });
    client.onSaveGrace(() => setSaveGraceCount((count) => count + 1));
    client.connect();
    const reportActivity = () => client.reportActivity();
    window.addEventListener('pointerdown', reportActivity);
    window.addEventListener('keydown', reportActivity);
    return () => {
      window.removeEventListener('pointerdown', reportActivity);
      window.removeEventListener('keydown', reportActivity);
      client.close();
    };
  }, []);

  return { connection, clock, remainingTotal, windDown, status, saveGraceCount };
}
