import { PARENT_PASSCODE_MIN_LENGTH } from '@kidnet/shared';
import { useState, type FormEvent } from 'react';
import { ApiFailure, api } from '../api.js';
import { useSubmission } from '../hooks.js';
import { ErrorText, Field, SubmissionError } from './ui.js';

interface PasscodeFormProps {
  /** Signs in with the passcode and does whatever follows. Errors are shown in the form. */
  login: (passcode: string) => Promise<void>;
  /** The passcode was cleared by a physical reset, so a new one must be chosen. */
  onResetRequired?: () => void;
  submitLabel?: string;
}

export function PasscodeForm({ login, onResetRequired, submitLabel = 'Sign in' }: PasscodeFormProps) {
  const [passcode, setPasscode] = useState('');
  const form = useSubmission();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await form.run(async () => {
      try {
        await login(passcode);
      } catch (error) {
        if (error instanceof ApiFailure && error.code === 'passcode_reset_required') onResetRequired?.();
        throw error;
      }
    });
    setPasscode('');
  };

  return (
    <form className="stack" onSubmit={(event) => void submit(event)}>
      <Field label="Parent passcode">
        <input
          type="password"
          name="passcode"
          autoComplete="current-password"
          required
          maxLength={128}
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
        />
      </Field>
      <SubmissionError form={form} />
      <button type="submit" className="primary" disabled={form.busy || form.lockedFor > 0}>
        {submitLabel}
      </button>
    </form>
  );
}

export function passcodeProblem(passcode: string, confirmation: string): string | null {
  if (passcode.length < PARENT_PASSCODE_MIN_LENGTH) {
    return `Use at least ${PARENT_PASSCODE_MIN_LENGTH} letters or numbers.`;
  }
  return passcode === confirmation ? null : 'The two passcodes do not match.';
}

interface NewPasscodeFieldsProps {
  passcode: string;
  confirmation: string;
  onChange: (values: { passcode: string; confirmation: string }) => void;
}

export function NewPasscodeFields({ passcode, confirmation, onChange }: NewPasscodeFieldsProps) {
  return (
    <>
      <Field label="Parent passcode" hint={`At least ${PARENT_PASSCODE_MIN_LENGTH} letters or numbers`}>
        <input
          type="password"
          name="new-passcode"
          autoComplete="new-password"
          required
          maxLength={128}
          value={passcode}
          onChange={(event) => onChange({ passcode: event.target.value, confirmation })}
        />
      </Field>
      <Field label="Passcode again">
        <input
          type="password"
          name="confirm-passcode"
          autoComplete="new-password"
          required
          maxLength={128}
          value={confirmation}
          onChange={(event) => onChange({ passcode, confirmation: event.target.value })}
        />
      </Field>
    </>
  );
}

/** Shown after a physical reset. Profiles, creations and packs are untouched. */
export function ResetPasscode({ onDone }: { onDone: () => void }) {
  const [values, setValues] = useState({ passcode: '', confirmation: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const form = useSubmission();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = passcodeProblem(values.passcode, values.confirmation);
    setProblem(found);
    if (found === null && (await form.run(() => api.resetPasscode(values.passcode)))) onDone();
  };

  return (
    <section className="panel narrow" aria-labelledby="reset-title">
      <h1 id="reset-title">Choose a new parent passcode</h1>
      <p>
        A grown-up reset the passcode on the KidNet box. Profiles, saved work and content packs are all
        still here.
      </p>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <NewPasscodeFields {...values} onChange={setValues} />
        <ErrorText>{problem}</ErrorText>
        <SubmissionError form={form} />
        <button type="submit" className="primary" disabled={form.busy}>
          Save passcode
        </button>
      </form>
    </section>
  );
}
