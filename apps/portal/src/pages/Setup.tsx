import { AGE_TIER_INFO, WINGS, type SetupResult } from '@kidnet/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiFailure, api } from '../api.js';
import { WingArt } from '../components/Art.js';
import { Avatar } from '../components/Avatar.js';
import { NewPasscodeFields, passcodeProblem } from '../components/PasscodeForms.js';
import { ProfileBasics } from '../components/ProfileBasics.js';
import { Check, ErrorText, Field } from '../components/ui.js';
import { WifiFields } from '../components/WifiFields.js';
import { WifiQr } from '../components/WifiQr.js';
import { useNow, useSubmission, type HealthReading } from '../hooks.js';
import { draftProblem, emptyDraft, toCreate, type ProfileDraft } from '../lib/profile-form.js';
import { browserTimezone, describeDrift, formatDateTime } from '../lib/time.js';
import { passphraseProblem, ssidProblem } from '../lib/wifi.js';
import { WING_COPY } from '../lib/wings.js';
import { navigate } from '../navigation.js';

const STEPS = ['Passcode', 'Wi-Fi', 'Clock', 'Explorers', 'Content', 'Review'] as const;
const MAX_PROFILES = 20;

const STARTER_PACKS = {
  learn: 'Kids’ encyclopedias, science simulations, story books, Blockly and Sugarizer activities',
  play: 'Open-source arcade and puzzle games, TIC-80 and WASM-4 carts, Flash classics',
  create: 'Paint, pixel art, flipbooks, comics, beats and stories',
  explore: 'Pocket museums, an offline atlas, The Family Fridge and The Daily Acorn',
} as const;

interface SetupProps {
  alreadyDone: boolean;
  health: HealthReading | null;
  onFinished: () => void;
}

export function Setup({ alreadyDone, health, onFinished }: SetupProps) {
  // Finishing also completes setup, and that must not close the summary.
  const [wasDone] = useState(alreadyDone);
  const [step, setStep] = useState(0);
  const [caregiverName, setCaregiverName] = useState('Parent');
  const [secret, setSecret] = useState({ passcode: '', confirmation: '' });
  const [wifi, setWifi] = useState({ ssid: 'KidNet', passphrase: '' });
  const [syncClock, setSyncClock] = useState(true);
  const [timezone] = useState(() => browserTimezone());
  const [children, setChildren] = useState<ProfileDraft[]>([]);
  const [draft, setDraft] = useState<ProfileDraft>(() => emptyDraft());
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<SetupResult | null>(null);
  const now = useNow();
  const form = useSubmission();
  const currentYear = new Date(now).getFullYear();

  useEffect(() => {
    if (wasDone) navigate('/', { replace: true });
  }, [wasDone]);
  if (wasDone) return null;

  const drift = health ? describeDrift(health.driftMs) : null;
  const hasDraft = draft.name.trim() !== '' || draft.pin !== '';

  const addChild = (): boolean => {
    const found = draftProblem(draft, true, currentYear);
    setProblem(found);
    if (found !== null) return false;
    setChildren([...children, draft]);
    setDraft(emptyDraft(children.length + 1));
    return true;
  };

  const goTo = (next: number) => {
    setProblem(null);
    form.setError(null);
    setStep(next);
    window.scrollTo(0, 0);
  };

  const finish = async () => {
    const done = await form.run(async () => {
      try {
        const answer = await api.completeSetup({
          passcode: secret.passcode,
          caregiverName: caregiverName.trim(),
          ssid: wifi.ssid,
          timezone,
          ...(syncClock && { isoTime: new Date().toISOString() }),
          profiles: children.map(toCreate),
        });
        setResult(answer);
      } catch (error) {
        if (error instanceof ApiFailure && error.code === 'setup_already_completed') {
          window.location.assign('/');
        }
        throw error;
      }
    });
    if (done) {
      onFinished();
      window.scrollTo(0, 0);
    }
  };

  const next = (event: FormEvent) => {
    event.preventDefault();
    let found: string | null = null;
    if (step === 0) {
      found = passcodeProblem(secret.passcode, secret.confirmation);
      if (caregiverName.trim() === '') found = 'Tell us what to call you.';
    }
    if (step === 1) found = ssidProblem(wifi.ssid) ?? passphraseProblem(wifi.passphrase);
    // A half-typed explorer is added or explained, never silently dropped.
    if (step === 3 && hasDraft && !addChild()) return;
    setProblem(found);
    if (found !== null) return;
    if (step < STEPS.length - 1) goTo(step + 1);
    else void finish();
  };

  if (result) {
    return (
      <main className="page setup">
        <section className="panel" aria-labelledby="done-title">
          <h1 id="done-title">KidNet is ready, {result.caregiver.displayName}!</h1>
          <p className="lead">
            {result.profiles.length === 0
              ? 'Add your first explorer from the dashboard.'
              : `${result.profiles.map((profile) => profile.name).join(', ')} can sign in now.`}
          </p>
          {syncClock && !result.clockApplied && (
            <p>The time zone was saved, but this system could not set its clock.</p>
          )}
          <WifiQr {...wifi} />
          <p>
            Wi-Fi name: <strong>{wifi.ssid}</strong>
            {wifi.passphrase && (
              <>
                <br />
                Password: <strong className="mono">{wifi.passphrase}</strong>
              </>
            )}
          </p>
          <p className="hint">Save a photo of this page. The password is not stored anywhere else on KidNet.</p>
          <button type="button" className="primary" onClick={() => navigate('/parent')}>
            Open the Parent Dashboard
          </button>
        </section>
      </main>
    );
  }

  const panels = [
    <>
      <h1>Make a parent passcode</h1>
      <p>This protects the dashboard where you set time limits. Keep it secret from the kids.</p>
      <Field label="Your name">
        <input
          name="caregiver-name"
          autoComplete="off"
          required
          maxLength={40}
          value={caregiverName}
          onChange={(event) => setCaregiverName(event.target.value)}
        />
      </Field>
      <NewPasscodeFields {...secret} onChange={setSecret} />
    </>,
    <>
      <h1>Name your Wi-Fi</h1>
      <p>
        Enter the network name and password that KidNet uses. The code lets phones and tablets join without
        typing.
      </p>
      <WifiFields wifi={wifi} onChange={setWifi} />
      {ssidProblem(wifi.ssid) === null && passphraseProblem(wifi.passphrase) === null && <WifiQr {...wifi} />}
      <p className="hint">
        This page does not change the radio itself. The name and password must match what was chosen when
        KidNet was installed.
      </p>
    </>,
    <>
      <h1>Set the clock</h1>
      <p>Bedtimes and daily limits follow KidNet’s clock, and it cannot look the time up online.</p>
      <dl>
        <dt>This device</dt>
        <dd>{formatDateTime(new Date(now).toISOString(), timezone)}</dd>
        <dt>KidNet</dt>
        <dd>{health ? formatDateTime(health.clockIso, timezone) : 'Checking…'}</dd>
        <dt>Time zone</dt>
        <dd>{timezone}</dd>
      </dl>
      <p role="status">{drift ? `KidNet’s clock is ${drift}.` : health && 'The two clocks agree.'}</p>
      <Check checked={syncClock} onChange={setSyncClock}>
        Copy the time from this device
      </Check>
    </>,
    <>
      <h1>Who will explore?</h1>
      {children.length > 0 && (
        <ul className="added-kids">
          {children.map((child, index) => (
            <li key={index}>
              <Avatar avatarKey={child.avatarKey} color={child.accentColor} size={48} />
              <span>
                <strong>{child.name.trim()}</strong> {AGE_TIER_INFO[child.ageTier].range}
              </span>
              <button
                type="button"
                aria-label={`Remove ${child.name.trim()}`}
                onClick={() => setChildren(children.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {children.length < MAX_PROFILES && (
        <>
          <ProfileBasics draft={draft} onChange={setDraft} isNew currentYear={currentYear} />
          <button type="button" onClick={addChild}>
            Add explorer
          </button>
        </>
      )}
      <p className="hint">You can add more explorers and set their time limits later.</p>
    </>,
    <>
      <h1>What’s inside</h1>
      <p>
        KidNet has four wings. Everything runs from the box, with no internet. Starter packs are added by the
        KidNet installer or from a USB drive.
      </p>
      <ul className="packs">
        {WINGS.map((wing) => (
          <li key={wing} className={`wing-${wing}`}>
            <WingArt wing={wing} />
            <div>
              <h2>{WING_COPY[wing].title}</h2>
              <p>{STARTER_PACKS[wing]}</p>
            </div>
          </li>
        ))}
      </ul>
    </>,
    <>
      <h1>Ready to finish?</h1>
      <dl>
        <dt>Your name</dt>
        <dd>{caregiverName.trim()}</dd>
        <dt>Wi-Fi name</dt>
        <dd>{wifi.ssid}</dd>
        <dt>Time zone</dt>
        <dd>
          {timezone}
          {syncClock && ', and copy the time from this device'}
        </dd>
        <dt>Explorers</dt>
        <dd>{children.map((child) => child.name.trim()).join(', ') || 'None yet'}</dd>
      </dl>
    </>,
  ];

  return (
    <main className="page setup">
      <ol className="steps" aria-label="Setup steps">
        {STEPS.map((name, index) => (
          <li key={name} className={index < step ? 'done' : ''} aria-current={index === step ? 'step' : undefined}>
            <span>{name}</span>
          </li>
        ))}
      </ol>
      <form className="panel" noValidate onSubmit={next}>
        {panels[step]}
        <ErrorText>{problem ?? form.error}</ErrorText>
        <div className="row setup-actions">
          {step > 0 && (
            <button type="button" onClick={() => goTo(step - 1)}>
              Back
            </button>
          )}
          <button type="submit" className="primary" disabled={form.busy}>
            {step < STEPS.length - 1 ? 'Next' : 'Finish setup'}
          </button>
        </div>
      </form>
    </main>
  );
}
