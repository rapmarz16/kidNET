import {
  ACCESS_LEVELS,
  AGE_TIER_INFO,
  WEEKDAYS,
  WINGS,
  type AccessLevel,
  type ChildProfile,
  type Weekday,
  type Wing,
} from '@kidnet/shared';
import { useState, type FormEvent } from 'react';
import { adminApi } from '../../api.js';
import { Avatar } from '../../components/Avatar.js';
import { ProfileBasics } from '../../components/ProfileBasics.js';
import { Check, Choice, ErrorText, Field, SubmissionError } from '../../components/ui.js';
import { useLoadable, useSubmission } from '../../hooks.js';
import {
  draftOf,
  draftProblem,
  emptyDraft,
  tierRules,
  toCreate,
  toUpdate,
  type ProfileDraft,
} from '../../lib/profile-form.js';
import { dayMode, fromEndInput, toEndInput, withDayMode, type TimeWindow } from '../../lib/schedule.js';
import { WING_COPY } from '../../lib/wings.js';

const ACCESS_COPY: Record<AccessLevel, { label: string; hint: string }> = {
  guided: { label: 'Guided', hint: 'Only hand-picked activities for their age, plus ones you allow.' },
  standard: { label: 'Standard', hint: 'Everything that suits their age.' },
  expanded: { label: 'Expanded', hint: 'Everything for their age, plus more challenging material.' },
};

const DAY_LABELS: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const loadProfiles = async (signal?: AbortSignal) => (await adminApi.profiles(signal)).profiles;
const dailyLabel = (minutes: number) => (minutes === 0 ? 'no limit' : `${minutes} min`);

export function ProfilesTab({ refreshBootstrap }: { refreshBootstrap: () => void }) {
  const { data: profiles, error, refresh } = useLoadable(loadProfiles);
  const [editing, setEditing] = useState<ChildProfile | 'new' | null>(null);

  if (editing) {
    return (
      <ProfileEditor
        profile={editing === 'new' ? null : editing}
        index={profiles?.length ?? 0}
        onClose={(changed) => {
          setEditing(null);
          window.scrollTo(0, 0);
          if (!changed) return;
          refresh();
          refreshBootstrap();
        }}
      />
    );
  }
  return (
    <>
      <div className="section-head">
        <h2>Profiles &amp; Rules</h2>
        <button type="button" className="primary" onClick={() => setEditing('new')}>
          Add a child
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
      {profiles?.length === 0 && <p className="lead">Add a child to give them their own page and rules.</p>}
      <ul className="stack-list">
        {profiles?.map((profile) => (
          <li key={profile.id} className="panel list-card">
            <Avatar avatarKey={profile.avatarKey} color={profile.accentColor} name={profile.name} size={56} />
            <div>
              <h3>{profile.name}</h3>
              <p>
                {AGE_TIER_INFO[profile.ageTier].label} ({AGE_TIER_INFO[profile.ageTier].range}) ·{' '}
                {ACCESS_COPY[profile.accessLevel].label}
              </p>
              <p className="hint">
                Weekdays {dailyLabel(profile.dailyQuotaWeekdayMinutes)}, weekends{' '}
                {dailyLabel(profile.dailyQuotaWeekendMinutes)}
              </p>
            </div>
            <button type="button" aria-label={`Edit ${profile.name}`} onClick={() => setEditing(profile)}>
              Edit
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

interface ProfileEditorProps {
  /** `null` for a new child. */
  profile: ChildProfile | null;
  index: number;
  onClose: (changed: boolean) => void;
}

function ProfileEditor({ profile, index, onClose }: ProfileEditorProps) {
  const [draft, setDraft] = useState(() => (profile ? draftOf(profile) : emptyDraft(index)));
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [currentYear] = useState(() => new Date().getFullYear());
  const form = useSubmission();
  const set = (change: Partial<ProfileDraft>) => setDraft({ ...draft, ...change });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const found = draftProblem(draft, profile === null, currentYear);
    setProblem(found);
    if (found !== null) return;
    if (profile === null) {
      if (await form.run(() => adminApi.createProfile(toCreate(draft)))) onClose(true);
      return;
    }
    const changes = toUpdate(profile, draft);
    if (changes === null) onClose(false);
    else if (await form.run(() => adminApi.updateProfile(profile.id, changes))) onClose(true);
  };

  const setWingQuota = (wing: Wing, change: Partial<{ minutes: number; exemptFromTotal: boolean }>) => {
    const next = { minutes: 0, exemptFromTotal: false, ...draft.wingQuotas[wing], ...change };
    const wingQuotas = { ...draft.wingQuotas, [wing]: next };
    if (next.minutes === 0 && !next.exemptFromTotal) delete wingQuotas[wing];
    set({ wingQuotas });
  };

  return (
    <form className="editor" noValidate onSubmit={(event) => void save(event)}>
      <h2>{profile ? `Edit ${profile.name}` : 'Add a child'}</h2>
      <section className="panel">
        <ProfileBasics draft={draft} onChange={setDraft} isNew={profile === null} currentYear={currentYear} />
      </section>

      <section className="panel">
        <div className="section-head">
          <h3>What they can open</h3>
          <button type="button" onClick={() => set(tierRules(draft.ageTier))}>
            Use suggested rules for ages {AGE_TIER_INFO[draft.ageTier].range}
          </button>
        </div>
        <Choice
          label="Access level"
          value={draft.accessLevel}
          options={ACCESS_LEVELS.map((level) => ({ value: level, label: ACCESS_COPY[level].label }))}
          onChange={(accessLevel) => set({ accessLevel })}
        />
        <p className="hint">{ACCESS_COPY[draft.accessLevel].hint}</p>
        <div className="row" role="group" aria-label="Open wings">
          {WINGS.map((wing) => (
            <Check
              key={wing}
              checked={draft.enabledWings.includes(wing)}
              onChange={(checked) =>
                set({ enabledWings: WINGS.filter((w) => (w === wing ? checked : draft.enabledWings.includes(w))) })
              }
            >
              {WING_COPY[wing].title}
            </Check>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>Daily time</h3>
        <div className="row">
          <MinutesField
            label="Weekday minutes"
            value={draft.dailyQuotaWeekdayMinutes}
            onChange={(dailyQuotaWeekdayMinutes) => set({ dailyQuotaWeekdayMinutes })}
          />
          <MinutesField
            label="Weekend minutes"
            value={draft.dailyQuotaWeekendMinutes}
            onChange={(dailyQuotaWeekendMinutes) => set({ dailyQuotaWeekendMinutes })}
          />
        </div>
        <p className="hint">0 means no limit.</p>
        <details>
          <summary>Limits for each wing</summary>
          <ul className="wing-quotas">
            {WINGS.map((wing) => (
              <li key={wing}>
                <MinutesField
                  label={`${WING_COPY[wing].title} minutes`}
                  value={draft.wingQuotas[wing]?.minutes ?? 0}
                  onChange={(minutes) => setWingQuota(wing, { minutes })}
                />
                <Check
                  checked={draft.wingQuotas[wing]?.exemptFromTotal ?? false}
                  onChange={(exemptFromTotal) => setWingQuota(wing, { exemptFromTotal })}
                >
                  Doesn’t use daily time
                </Check>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <ScheduleEditor draft={draft} onChange={set} />

      <section className="panel">
        <h3>Comfort</h3>
        <Check checked={draft.dyslexiaFont} onChange={(dyslexiaFont) => set({ dyslexiaFont })}>
          Easier-to-read letters and spacing
        </Check>
        <Check checked={draft.hideTimerDigits} onChange={(hideTimerDigits) => set({ hideTimerDigits })}>
          Show time as a ring, without numbers
        </Check>
        <Check checked={draft.chimesEnabled} onChange={(chimesEnabled) => set({ chimesEnabled })}>
          Play a soft chime when time is running low
        </Check>
      </section>

      <ErrorText>{problem}</ErrorText>
      <SubmissionError form={form} />
      <div className="row editor-actions">
        <button type="submit" className="primary" disabled={form.busy}>
          {profile ? 'Save changes' : 'Add child'}
        </button>
        <button type="button" onClick={() => onClose(false)}>
          Cancel
        </button>
      </div>

      {profile && (
        <section className="panel">
          <h3>Archive {profile.name}</h3>
          <p>
            Signs {profile.name} out and removes them from the sign-in page. Their saved work stays on KidNet.
          </p>
          {confirming ? (
            <div className="row">
              <button
                type="button"
                className="danger"
                disabled={form.busy}
                onClick={() =>
                  void form.run(() => adminApi.archiveProfile(profile.id)).then((done) => done && onClose(true))
                }
              >
                Yes, archive {profile.name}
              </button>
              <button type="button" onClick={() => setConfirming(false)}>
                Keep
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirming(true)}>
              Archive…
            </button>
          )}
        </section>
      )}
    </form>
  );
}

interface MinutesFieldProps {
  label: string;
  value: number;
  onChange: (minutes: number) => void;
}

function MinutesField({ label, value, onChange }: MinutesFieldProps) {
  return (
    <Field label={label}>
      <input
        type="number"
        min={0}
        max={1440}
        // Without the text conversion, clearing the box would leave a stubborn leading zero.
        value={String(value)}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Field>
  );
}

interface ScheduleEditorProps {
  draft: ProfileDraft;
  onChange: (change: Partial<ProfileDraft>) => void;
}

function ScheduleEditor({ draft: { schedule }, onChange }: ScheduleEditorProps) {
  const setWindows = (day: Weekday, windows: TimeWindow[]) =>
    onChange({ schedule: { ...schedule, [day]: windows } });
  const copyMonday = () =>
    onChange({
      schedule: schedule.mon
        ? Object.fromEntries(WEEKDAYS.map((day) => [day, schedule.mon!.map(([s, e]): TimeWindow => [s, e])]))
        : {},
    });

  return (
    <section className="panel">
      <div className="section-head">
        <h3>Allowed hours</h3>
        <button type="button" onClick={copyMonday}>
          Copy Monday to every day
        </button>
      </div>
      <ul className="schedule">
        {WEEKDAYS.map((day) => {
          const windows = schedule[day] ?? [];
          return (
            <li key={day}>
              <Field label={DAY_LABELS[day]}>
                <select
                  value={dayMode(schedule, day)}
                  onChange={(event) =>
                    onChange({ schedule: withDayMode(schedule, day, event.target.value as 'any' | 'hours' | 'closed') })
                  }
                >
                  <option value="any">Any time</option>
                  <option value="hours">Set hours</option>
                  <option value="closed">Closed</option>
                </select>
              </Field>
              {windows.map((window, index) => {
                const update = (next: TimeWindow) =>
                  setWindows(day, windows.map((other, i) => (i === index ? next : other)));
                return (
                  <div key={index} className="window">
                    <input
                      type="time"
                      aria-label={`${DAY_LABELS[day]} opens`}
                      value={window[0]}
                      onChange={(event) => update([event.target.value, window[1]])}
                    />
                    <span>to</span>
                    <input
                      type="time"
                      aria-label={`${DAY_LABELS[day]} closes`}
                      value={toEndInput(window[1])}
                      onChange={(event) => update([window[0], fromEndInput(event.target.value)])}
                    />
                    {windows.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${DAY_LABELS[day]} window ${index + 1}`}
                        onClick={() => setWindows(day, windows.filter((_, i) => i !== index))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
              {windows.length > 0 && windows.length < 12 && (
                <button type="button" onClick={() => setWindows(day, [...windows, ['', '']])}>
                  Add hours
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
