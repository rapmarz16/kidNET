import type { BoardChild, FamilyBoard } from '@kidnet/shared';
import { useState } from 'react';
import { adminApi } from '../../api.js';
import { Avatar } from '../../components/Avatar.js';
import { ErrorText, Field } from '../../components/ui.js';
import { kidnetNow, useLoadable, useSubmission, type LiveSession } from '../../hooks.js';
import { boardStatus, boardTime } from '../../lib/board.js';
import { formatMinutes, formatTime, localParts, nextLocalTime } from '../../lib/time.js';
import { linkTo } from '../../navigation.js';

export function BoardTab({ session, timezone }: { session: LiveSession; timezone: string }) {
  // The live connection takes over as soon as it delivers its first board.
  const first = useLoadable<FamilyBoard>(adminApi.overview);
  const board = session.board ?? first.data;
  const { busy, error, run } = useSubmission();

  if (!board) return <ErrorText>{first.error}</ErrorText>;
  const paused = board.children.filter((child) => child.isPaused);
  const allPaused = board.children.length > 0 && paused.length === board.children.length;

  return (
    <>
      <div className="section-head">
        <h2>Live Family Board</h2>
        {paused.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(() => Promise.all(paused.map(({ profile }) => adminApi.setPaused(profile.id, false))))
            }
          >
            Resume All
          </button>
        )}
        <button
          type="button"
          className="primary"
          disabled={busy || allPaused || board.children.length === 0}
          onClick={() => void run(adminApi.pauseAll)}
        >
          {allPaused ? 'Everyone is paused' : 'Pause All'}
        </button>
      </div>
      {session.connection !== 'open' && (
        <p role="status" className="hint">
          Live updates are reconnecting…
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      {board.children.length === 0 && (
        <section className="empty">
          <p className="lead">No explorers yet.</p>
          <a className="button primary" {...linkTo('/parent/profiles')}>
            Add a child
          </a>
        </section>
      )}
      <ul className="board">
        {board.children.map((child) => (
          <BoardCard key={child.profile.id} child={child} session={session} timezone={timezone} />
        ))}
      </ul>
    </>
  );
}

function BoardCard({ child, session, timezone }: { child: BoardChild; session: LiveSession; timezone: string }) {
  const { profile, scheduleState } = child;
  const { busy, error, run } = useSubmission();
  const status = boardStatus(child);
  const hasOverride = scheduleState.source === 'override';

  return (
    <li className="panel board-card" aria-label={profile.name}>
      <div className="board-who">
        <Avatar avatarKey={profile.avatarKey} color={profile.accentColor} name={profile.name} size={64} />
        <div>
          <h3>{profile.name}</h3>
          <p className={`status status-${status.tone}`}>{status.text}</p>
        </div>
        <p className="board-time">{boardTime(child)}</p>
      </div>
      <p className="hint">
        {formatMinutes(child.usedTodaySeconds)} used today
        {child.bonusMinutesToday > 0 && ` · ${child.bonusMinutesToday} min bonus`}
        {hasOverride &&
          scheduleState.closesAt &&
          ` · bedtime moved to ${formatTime(Date.parse(scheduleState.closesAt), timezone)}`}
      </p>
      <div className="board-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(() => adminApi.setPaused(profile.id, !child.isPaused))}
        >
          {child.isPaused ? 'Resume' : 'Pause'}
        </button>
        {[15, 30].map((minutes) => (
          <button
            key={minutes}
            type="button"
            disabled={busy}
            aria-label={`Add ${minutes} minutes for ${profile.name}`}
            onClick={() => void run(() => adminApi.addBonus(profile.id, minutes))}
          >
            +{minutes}m
          </button>
        ))}
      </div>
      <details>
        <summary>Bedtime Override</summary>
        <BedtimeForm
          busy={busy}
          hasOverride={hasOverride}
          suggestTime={() => localParts(kidnetNow(session, Date.now()) + 60 * 60_000, timezone).time}
          onSet={(time) =>
            void run(() => {
              const until = time && nextLocalTime(time, kidnetNow(session, Date.now()), timezone);
              return adminApi.overrideBedtime(profile.id, until ? new Date(until).toISOString() : null);
            })
          }
        />
      </details>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

interface BedtimeFormProps {
  busy: boolean;
  hasOverride: boolean;
  suggestTime: () => string;
  onSet: (time: string | null) => void;
}

function BedtimeForm({ busy, hasOverride, suggestTime, onSet }: BedtimeFormProps) {
  const [time, setTime] = useState(suggestTime);
  return (
    <form
      className="row"
      onSubmit={(event) => {
        event.preventDefault();
        onSet(time);
      }}
    >
      <Field label="Stay open until">
        <input type="time" required value={time} onChange={(event) => setTime(event.target.value)} />
      </Field>
      <button type="submit" disabled={busy}>
        Allow
      </button>
      {hasOverride && (
        <button type="button" disabled={busy} onClick={() => onSet(null)}>
          End override
        </button>
      )}
    </form>
  );
}
