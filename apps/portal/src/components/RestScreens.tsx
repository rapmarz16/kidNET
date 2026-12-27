import type { ChildSession, SessionStatus, Wing } from '@kidnet/shared';
import { useState } from 'react';
import { adminApi, api } from '../api.js';
import { kidnetNow, useNow, type Auth, type LiveSession } from '../hooks.js';
import { WING_COPY } from '../lib/wings.js';
import { describeNextOpen } from '../lib/time.js';
import { linkTo } from '../navigation.js';
import { NightScene, PauseArt, WingArt } from './Art.js';
import { PasscodeForm } from './PasscodeForms.js';
import { Choice } from './ui.js';

const EXTRA_MINUTES = [15, 30, 60] as const;

interface SleepScreenProps {
  me: ChildSession;
  status: Extract<SessionStatus, 'locked_quota' | 'locked_schedule'>;
  session: LiveSession;
  timezone: string;
  wing: Wing | null;
  auth: Auth;
  /** Tells the sign-in page who to welcome back once time was added. */
  onUnlocked: (result: { profileId: string; notice: string }) => void;
}

export function SleepScreen({ me, status, session, timezone, wing, auth, onUnlocked }: SleepScreenProps) {
  const now = useNow(true, 30_000);
  const [minutes, setMinutes] = useState<number>(EXTRA_MINUTES[0]);
  const { nextOpenAt } = me.scheduleState;
  const { id: profileId, name } = me.profile;

  const unlock = async (passcode: string) => {
    let granted = false;
    let signedIn = false;
    try {
      // This device has one session, so the grown-up briefly takes over and then hands it back.
      await auth.hold(async () => {
        await api.parentLogin(passcode);
        signedIn = true;
        try {
          if (status === 'locked_schedule') {
            const until = kidnetNow(session, Date.now()) + minutes * 60_000;
            await adminApi.overrideBedtime(profileId, new Date(until).toISOString());
          }
          const remaining = session.status !== null ? session.remainingTotal : me.remainingTotalSeconds;
          if (status === 'locked_quota' || remaining === 0) {
            await adminApi.addBonus(profileId, minutes);
          }
          granted = true;
        } finally {
          await api.logout();
        }
      });
    } finally {
      if (signedIn) {
        onUnlocked({
          profileId,
          notice: granted
            ? `${minutes} more minutes for ${name}!`
            : 'The extra time could not be added. Please try again from the parent dashboard.',
        });
        await auth.refresh();
      }
    }
  };

  const otherWings = me.profile.enabledWings.filter((other) => other !== wing);
  return (
    <main className="rest">
      <div className="rest-body">
        <NightScene />
        <h1>See you {status === 'locked_schedule' && nextOpenAt ? 'soon' : 'tomorrow'}, {name}!</h1>
        {status === 'locked_schedule' ? (
          <p className="lead">
            {nextOpenAt
              ? `KidNet is sleeping. It opens again ${describeNextOpen(nextOpenAt, kidnetNow(session, now), timezone)}.`
              : 'KidNet is sleeping right now.'}
          </p>
        ) : (
          <p className="lead">
            That’s all your time for today. {nextOpenAt
              ? `KidNet opens again ${describeNextOpen(nextOpenAt, kidnetNow(session, now), timezone)}.`
              : 'You get fresh time tomorrow.'}
          </p>
        )}

        <details className="ask">
          <summary>Ask a Grown-Up (+Time)</summary>
          <div className="stack">
            <Choice
              label="Extra time"
              value={minutes}
              options={EXTRA_MINUTES.map((value) => ({ value, label: `+${value} min` }))}
              onChange={setMinutes}
            />
            <PasscodeForm submitLabel={`Add ${minutes} minutes`} login={unlock} />
            <a {...linkTo('/parent')}>Open the parent dashboard</a>
          </div>
        </details>

        {status === 'locked_quota' && otherWings.length > 0 && (
          <details className="ask">
            <summary>Is another wing still open?</summary>
            <p>Some wings may not use up your daily time. Peek inside:</p>
            <div className="row">
              {otherWings.map((other) => (
                <a key={other} className="button" {...linkTo(`/wing/${other}`)}>
                  {WING_COPY[other].title}
                </a>
              ))}
            </div>
          </details>
        )}
      </div>
    </main>
  );
}

export function PauseScreen() {
  return (
    <main className="rest rest-pause">
      <div className="rest-body">
        <PauseArt />
        <h1>
          Paused by a <span className="nowrap">grown-up</span> — see you soon!
        </h1>
        <p className="lead">This page wakes up by itself.</p>
        <a {...linkTo('/parent')}>Grown-Ups</a>
      </div>
    </main>
  );
}

/** Only this wing's own daily cap ran out. */
export function WingRest({ wing }: { wing: Wing }) {
  return (
    <main className="page">
      <section className={`panel wing-rest wing-${wing}`}>
        <WingArt wing={wing} />
        <h1>That’s all the {WING_COPY[wing].title} time for today</h1>
        <p className="lead">The rest of KidNet is still open.</p>
        <a className="button primary" {...linkTo('/')}>
          Back to Home
        </a>
      </section>
    </main>
  );
}
