import { WINGS, type Health, type SessionStatus, type WindDownLevel, type Wing } from '@kidnet/shared';
import type { Loadable, SessionReadout } from '../hooks.js';
import { navigate } from '../navigation.js';

const WING_COPY: Record<Wing, { title: string; summary: string }> = {
  explore: { title: 'Explore', summary: 'Pocket museums, an atlas and the family fridge.' },
  learn: { title: 'Learn', summary: 'Encyclopedias, science labs and stories.' },
  play: { title: 'Play', summary: 'Puzzles, arcade classics and games to share.' },
  create: { title: 'Create', summary: 'Paint, animate, make comics and beats.' },
};

const CONNECTION_COPY = {
  connecting: 'Connecting…',
  open: 'Connected',
  closed: 'Disconnected, retrying',
} as const;

const STATUS_COPY: Record<SessionStatus, string> = {
  active: 'Active',
  paused: 'Paused by parent',
  locked_quota: 'Time is up for today',
  locked_schedule: 'Bedtime sleep screen',
};

const WIND_DOWN_COPY: Record<WindDownLevel, string> = {
  '10m': '10 minutes left today — start wrapping up.',
  '5m': '5 minutes left — find a cozy stopping point.',
  '1m': '1 minute left — almost time to rest.',
  grace_2m: 'Create Wing 2-minute grace window — saving your work automatically.',
};

function formatRemaining(seconds: number | null): string {
  if (seconds === null) return 'Unlimited';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
}

interface HomeProps {
  health: Loadable<Health>;
  session: SessionReadout;
}

export function Home({ health, session }: HomeProps) {
  const clockIso = session.clock?.clockIso ?? health.data?.clockIso;
  const lockedOrPaused = session.status !== null && session.status !== 'active';

  return (
    <>
      <header className="home-header">
        <img src="/icon.svg" width="48" height="48" alt="" />
        <h1>KidNet</h1>
        <button type="button" onClick={() => navigate('/welcome')}>
          Welcome page
        </button>
      </header>

      {lockedOrPaused && session.status && (
        <section className="banner banner-locked" role="status" aria-live="polite">
          <strong>{STATUS_COPY[session.status]}</strong>
          <span>Use the Dev network simulator below to resume or add bonus time.</span>
        </section>
      )}

      {!lockedOrPaused && session.windDown && (
        <section
          className={`banner ${session.windDown === 'grace_2m' ? 'banner-grace' : 'banner-warn'}`}
          role="status"
          aria-live="polite"
        >
          <strong>{WIND_DOWN_COPY[session.windDown]}</strong>
          {session.windDown === 'grace_2m' && (
            <span>
              Auto-save callback triggered ({session.saveGraceCount}{' '}
              {session.saveGraceCount === 1 ? 'time' : 'times'}).
            </span>
          )}
        </section>
      )}

      <ul className="wings">
        {WINGS.map((wing) => (
          <li key={wing} className={`wing wing-${wing}`}>
            <h2>{WING_COPY[wing].title}</h2>
            <p>{WING_COPY[wing].summary}</p>
            <p className="wing-status">Not built yet</p>
          </li>
        ))}
      </ul>

      <section className="card" aria-labelledby="status-title">
        <h2 id="status-title">System status</h2>
        {health.error && <p role="alert">{health.error}</p>}
        <dl>
          <dt>Server</dt>
          <dd>{health.error ? 'Not reachable' : health.data ? 'Running' : 'Checking…'}</dd>
          <dt>Live connection</dt>
          <dd>{CONNECTION_COPY[session.connection]}</dd>
          <dt>KidNet clock</dt>
          <dd>{clockIso ? new Date(clockIso).toLocaleString() : 'Unknown'}</dd>
          <dt>Session status</dt>
          <dd>{session.status ? STATUS_COPY[session.status] : 'Active'}</dd>
          <dt>Remaining quota</dt>
          <dd>{formatRemaining(session.remainingTotal)}</dd>
          {session.saveGraceCount > 0 && (
            <>
              <dt>Create auto-save</dt>
              <dd>Triggered {session.saveGraceCount}x via onSaveGrace()</dd>
            </>
          )}
          <dt>Database</dt>
          <dd>
            {health.data
              ? `Schema ${health.data.schemaVersion}, WAL ${health.data.walMode ? 'on' : 'off'}`
              : 'Unknown'}
          </dd>
        </dl>
      </section>
    </>
  );
}
