import type { WindDownLevel } from '@kidnet/shared';
import { useEffect, useState } from 'react';
import { useNow } from '../hooks.js';
import { playChime } from '../lib/chime.js';
import { windDownCopy } from '../lib/session-view.js';
import { formatCountdown } from '../lib/time.js';
import { navigate } from '../navigation.js';

const TOAST_MS = 20_000;
const GRACE_SECONDS = 120;

/** Remount with a new `key` for each milestone. */
export function WindDownToast({ level, hideDigits }: { level: WindDownLevel; hideDigits: boolean }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), TOAST_MS);
    return () => clearTimeout(timer);
  }, []);
  // The live region stays in place, so that screen readers announce what appears in it.
  return (
    <div className="toast-region" role="status">
      {visible && (
        <div className={`toast toast-${level}`}>
          <span>{windDownCopy(level, hideDigits)}</span>
          <button type="button" onClick={() => setVisible(false)}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}

/** Chimes once per milestone. */
export function useWindDownChime(level: WindDownLevel | null, enabled: boolean): void {
  useEffect(() => {
    if (level && enabled) playChime(level);
  }, [level, enabled]);
}

interface SaveGraceProps {
  /** ISO time on KidNet's clock, or `null` while it is being fetched. */
  graceEndsAt: string | null;
  kidnetNow: (now: number) => number;
  hideDigits: boolean;
  isSaving: boolean;
}

/** Docked rather than modal, so a child can still reach their studio's own save button. */
export function SaveGrace({ graceEndsAt, kidnetNow, hideDigits, isSaving }: SaveGraceProps) {
  const now = useNow();
  const left =
    graceEndsAt === null
      ? GRACE_SECONDS
      : Math.min(GRACE_SECONDS, Math.max(0, (Date.parse(graceEndsAt) - kidnetNow(now)) / 1000));
  return (
    <aside className="grace" aria-labelledby="grace-title">
      <div>
        <h2 id="grace-title" role="status">
          {windDownCopy('grace_2m', hideDigits)}
        </h2>
        <p>{isSaving ? 'Your studio is saving your work now.' : 'Getting ready to save your work…'}</p>
      </div>
      {!hideDigits && (
        <p className="grace-clock" role="timer" aria-label="Time left to save">
          {formatCountdown(left)}
        </p>
      )}
      <progress max={GRACE_SECONDS} value={left} aria-label="Time left to save" />
      <button type="button" onClick={() => navigate('/')}>
        I’m finished
      </button>
    </aside>
  );
}
