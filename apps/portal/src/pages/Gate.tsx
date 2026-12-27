import type { Bootstrap, ChildSession, PublicProfile } from '@kidnet/shared';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api } from '../api.js';
import { Avatar } from '../components/Avatar.js';
import { ResetPasscode } from '../components/PasscodeForms.js';
import { PinPad } from '../components/PinPad.js';
import { SubmissionError } from '../components/ui.js';
import { useSubmission } from '../hooks.js';
import { linkTo, navigate } from '../navigation.js';

interface GateProps {
  bootstrap: Bootstrap;
  isCaregiver: boolean;
  /** Who was just given more time, so they only need their PIN. */
  welcomeBack: { profileId: string; notice: string } | null;
  onKidLogin: (session: ChildSession) => void;
  onPasscodeReset: () => void;
  /** Checks again what this device may do, after it could not sign in by itself. */
  onRetry: () => Promise<void>;
}

/** Everything a device may show at `/` before a child is signed in. */
export function Gate({ bootstrap, isCaregiver, welcomeBack, onKidLogin, onPasscodeReset, onRetry }: GateProps) {
  if (bootstrap.passcodeResetRequired) {
    return (
      <main className="page">
        <ResetPasscode onDone={onPasscodeReset} />
      </main>
    );
  }
  const { device, boundProfile, profilesPublic } = bootstrap;
  if (device?.approvalStatus === 'blocked') {
    return (
      <Notice title="This device is taking a break">
        <p className="lead">A grown-up has paused KidNet on this device.</p>
        <a {...linkTo('/parent')}>Parent sign-in</a>
      </Notice>
    );
  }
  if (device?.approvalStatus === 'pending') {
    return (
      <Notice title="Waiting for a grown-up">
        <p className="lead">This device is new here. Show a grown-up this code so they can let it in.</p>
        <p className="pairing" aria-label={`Pairing code ${[...(bootstrap.pairingCode ?? '')].join(' ')}`}>
          {bootstrap.pairingCode ?? '····'}
        </p>
        <p className="hint">This page opens by itself once the device is approved.</p>
        <button type="button" onClick={() => navigate('/parent')}>
          Grown-Ups Sign In
        </button>
      </Notice>
    );
  }
  if (device?.bindingMode === 'auto_login' && boundProfile) {
    return <AutoLogin profile={boundProfile} onKidLogin={onKidLogin} onRetry={onRetry} />;
  }
  return (
    <Picker
      // A different welcome-back child or a newly bound device starts the picker over.
      key={`${welcomeBack?.profileId ?? ''}|${boundProfile?.id ?? ''}`}
      profiles={profilesPublic}
      preselectedId={welcomeBack?.profileId ?? boundProfile?.id ?? null}
      notice={welcomeBack?.notice ?? null}
      isBound={boundProfile !== null}
      isCaregiver={isCaregiver}
      onKidLogin={onKidLogin}
    />
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="page">
      <section className="panel notice">
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}

interface AutoLoginProps extends Pick<GateProps, 'onKidLogin' | 'onRetry'> {
  profile: PublicProfile;
}

function AutoLogin({ profile, onKidLogin, onRetry }: AutoLoginProps) {
  const { busy, run, ...form } = useSubmission();
  const signIn = useCallback(
    (isCurrent: () => boolean = () => true) =>
      run(async () => {
        const session = await api.kidLogin({});
        if (isCurrent()) onKidLogin(session);
      }),
    [run, onKidLogin],
  );

  useEffect(() => {
    let current = true;
    // Deferred, so that React's development double-mount sends one request rather than two.
    const timer = setTimeout(() => void signIn(() => current));
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [signIn]);

  return (
    <Notice title={`Hello, ${profile.name}!`}>
      <Avatar avatarKey={profile.avatarKey} color={profile.accentColor} name={profile.name} size={112} />
      {form.error ? (
        <>
          <SubmissionError form={form} />
          <button type="button" disabled={busy} onClick={() => void onRetry().then(() => signIn())}>
            Try again
          </button>
        </>
      ) : (
        <p className="lead">Opening KidNet…</p>
      )}
    </Notice>
  );
}

interface PickerProps {
  profiles: PublicProfile[];
  preselectedId: string | null;
  notice: string | null;
  isBound: boolean;
  isCaregiver: boolean;
  onKidLogin: GateProps['onKidLogin'];
}

function Picker({ profiles, preselectedId, notice, isBound, isCaregiver, onKidLogin }: PickerProps) {
  const [chosenId, setChosenId] = useState(preselectedId);
  const chosen = profiles.find((profile) => profile.id === chosenId) ?? null;

  return (
    <main className="page gate">
      {notice && (
        <p className="gate-notice" role="status">
          {notice}
        </p>
      )}
      {chosen ? (
        <PinEntry
          key={chosen.id}
          profile={chosen}
          onKidLogin={onKidLogin}
          onBack={isBound ? undefined : () => setChosenId(null)}
        />
      ) : (
        <>
          <h1>Who’s Exploring?</h1>
          {profiles.length === 0 && (
            <p className="lead">Nobody is here yet. A grown-up can add the first explorer.</p>
          )}
          <ul className="kids">
            {profiles.map((profile) => (
              <li key={profile.id}>
                <button type="button" onClick={() => setChosenId(profile.id)}>
                  <Avatar avatarKey={profile.avatarKey} color={profile.accentColor} name={profile.name} size={120} />
                  <span>{profile.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <a className="grown-ups" {...linkTo('/parent')}>
        {isCaregiver ? 'Back to the parent dashboard' : 'Grown-Ups'}
      </a>
    </main>
  );
}

interface PinEntryProps {
  profile: PublicProfile;
  onKidLogin: GateProps['onKidLogin'];
  onBack?: () => void;
}

function PinEntry({ profile, onKidLogin, onBack }: PinEntryProps) {
  const form = useSubmission();
  const { run } = form;
  const signIn = useCallback(
    (pin: string) => {
      void run(async () => onKidLogin(await api.kidLogin({ profileId: profile.id, pin })));
    },
    [run, onKidLogin, profile.id],
  );

  return (
    <section className={`pin-entry ${profile.ageTier === 1 ? 'tier-1' : ''}`} aria-labelledby="pin-title">
      <Avatar avatarKey={profile.avatarKey} color={profile.accentColor} name={profile.name} size={96} />
      <h1 id="pin-title">Hi, {profile.name}!</h1>
      <p className="lead">
        Tap your secret numbers{profile.pinHintEmoji && <span className="pin-hint"> {profile.pinHintEmoji}</span>}
      </p>
      <PinPad disabled={form.busy || form.lockedFor > 0} onPin={signIn} />
      <SubmissionError form={form} />
      {onBack && (
        <button type="button" onClick={onBack}>
          That’s not me
        </button>
      )}
    </section>
  );
}
