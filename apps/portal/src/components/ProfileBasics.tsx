import { AGE_TIERS, AGE_TIER_INFO, KID_PIN_LENGTH } from '@kidnet/shared';
import { AVATARS, HINT_EMOJI } from '../lib/avatars.js';
import { tierForBirthYear, tierRules, type ProfileDraft } from '../lib/profile-form.js';
import { Avatar } from './Avatar.js';
import { Choice, Field } from './ui.js';

interface ProfileBasicsProps {
  draft: ProfileDraft;
  onChange: (draft: ProfileDraft) => void;
  isNew: boolean;
  currentYear: number;
}

/** Who a child is: name, picture, age and PIN. Shared by the setup wizard and the dashboard. */
export function ProfileBasics({ draft, onChange, isNew, currentYear }: ProfileBasicsProps) {
  const set = (change: Partial<ProfileDraft>) => onChange({ ...draft, ...change });
  /** A new child starts from their tier's rules. Existing rules are never changed unasked. */
  const setAge = (birthYear: string, ageTier: ProfileDraft['ageTier']) =>
    set({ birthYear, ageTier, ...(isNew && ageTier !== draft.ageTier && tierRules(ageTier)) });

  return (
    <>
      <Field label="Name">
        <input
          name="child-name"
          autoComplete="off"
          required
          maxLength={40}
          value={draft.name}
          onChange={(event) => set({ name: event.target.value })}
        />
      </Field>

      <fieldset>
        <legend>Picture</legend>
        <div className="avatar-grid">
          {AVATARS.map((avatar) => (
            <label key={avatar.key}>
              <input
                type="radio"
                name="avatar"
                className="visually-hidden"
                aria-label={avatar.label}
                checked={draft.avatarKey === avatar.key}
                onChange={() => set({ avatarKey: avatar.key, accentColor: avatar.color })}
              />
              <Avatar avatarKey={avatar.key} color={avatar.color} size={56} />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>Age</legend>
        <Field label="Birth year (optional)" hint="Picks the age group for you">
          <input
            name="birth-year"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={draft.birthYear}
            onChange={(event) => {
              const birthYear = event.target.value;
              setAge(birthYear, tierForBirthYear(birthYear, currentYear) ?? draft.ageTier);
            }}
          />
        </Field>
        <Choice
          label="Age group"
          value={draft.ageTier}
          options={AGE_TIERS.map((tier) => ({
            value: tier,
            label: (
              <>
                {AGE_TIER_INFO[tier].range} <small>{AGE_TIER_INFO[tier].label}</small>
              </>
            ),
          }))}
          onChange={(ageTier) => setAge(draft.birthYear, ageTier)}
        />
      </fieldset>

      <fieldset>
        <legend>PIN</legend>
        <Field label={isNew ? `${KID_PIN_LENGTH}-digit PIN` : 'New PIN'} hint={isNew ? undefined : 'Leave empty to keep the current PIN'}>
          <input
            name="pin"
            inputMode="numeric"
            autoComplete="off"
            maxLength={KID_PIN_LENGTH}
            required={isNew}
            value={draft.pin}
            onChange={(event) => set({ pin: event.target.value.replace(/\D/g, '') })}
          />
        </Field>
        <div className="choice" role="group" aria-label="Picture hint">
          <span className="field-label">Picture hint</span>
          {[null, ...HINT_EMOJI].map((emoji) => (
            <button
              key={emoji ?? ''}
              type="button"
              aria-pressed={draft.pinHintEmoji === emoji}
              onClick={() => set({ pinHintEmoji: emoji })}
            >
              {emoji ?? 'None'}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}
