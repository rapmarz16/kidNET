import {
  ACCESS_LEVELS,
  AGE_TIERS,
  AGE_TIER_INFO,
  INPUT_MODES,
  WINGS,
  type AdminContentBulkPatch,
  type AgeTier,
  type ChildProfile,
  type InputMode,
  type OverrideDecision,
} from '@kidnet/shared';
import { useMemo, useState } from 'react';
import { adminApi, orWhenMissing } from '../../api.js';
import { Check, ErrorText, Field } from '../../components/ui.js';
import { useLoadable, useSubmission } from '../../hooks.js';
import { overrideKey, readAdminContent, type AdminContentItem } from '../../lib/admin-content.js';
import { genreLabel } from '../../lib/catalog.js';
import { ITEM_TYPE_LABELS, WING_COPY } from '../../lib/wings.js';

const PAGE_SIZE = 50;
/** The most items the server changes in one request. */
const BULK_LIMIT = 500;
const INPUT_LABELS: Record<InputMode, string> = { touch: 'Touch', mouse: 'Mouse', keyboard: 'Keyboard' };

const load = async (signal?: AbortSignal) => {
  const [raw, { profiles }] = await Promise.all([
    orWhenMissing(adminApi.content(signal), null),
    adminApi.profiles(signal),
  ]);
  return { content: raw === null ? null : readAdminContent(raw), profiles };
};

type FilterKey = 'q' | 'wing' | 'pack' | 'itemType' | 'genre' | 'input' | 'licenseSpdx';
const NO_FILTERS: Record<FilterKey, string> = {
  q: '',
  wing: '',
  pack: '',
  itemType: '',
  genre: '',
  input: '',
  licenseSpdx: '',
};

function matches(item: AdminContentItem, filters: Record<FilterKey, string>): boolean {
  const { q, input, ...exact } = filters;
  return (
    item.title.toLowerCase().includes(q.trim().toLowerCase()) &&
    (input === '' || item.inputModes.some((mode) => mode === input)) &&
    Object.entries(exact).every(([key, value]) => value === '' || item[key as keyof typeof exact] === value)
  );
}

export function ContentTab() {
  const { data, error, refresh } = useLoadable(load);
  return (
    <>
      <h2>Content Library</h2>
      <ErrorText>{error}</ErrorText>
      {data && (data.content === null || data.content.items.length === 0) && (
        <section className="empty">
          <p className="lead">No content packs are installed yet.</p>
          <p>
            Once packs are installed you can sort them by pack, kind, genre and license here, and allow or block
            each activity for each child.
          </p>
        </section>
      )}
      {data?.content && data.content.items.length > 0 && (
        <Library
          items={data.content.items}
          overrides={data.content.overrides}
          profiles={data.profiles}
          onChanged={refresh}
        />
      )}
    </>
  );
}

interface LibraryProps {
  items: AdminContentItem[];
  overrides: ReadonlyMap<string, OverrideDecision>;
  profiles: ChildProfile[];
  onChanged: () => void;
}

function Library({ items, overrides, profiles, onChanged }: LibraryProps) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState(PAGE_SIZE);
  const { busy, error, run } = useSubmission();

  const options = useMemo(() => {
    const unique = (values: Array<string | null>) =>
      [...new Set(values.filter((value) => value !== null))].sort((a, b) => a.localeCompare(b));
    return {
      pack: unique(items.map((item) => item.pack)),
      itemType: unique(items.map((item) => item.itemType)),
      genre: unique(items.map((item) => item.genre)),
      licenseSpdx: unique(items.map((item) => item.licenseSpdx)),
    };
  }, [items]);
  const visible = useMemo(() => items.filter((item) => matches(item, filters)), [items, filters]);

  // Hidden items leave the selection, so a bulk change only touches what can be seen.
  const setFilter = (key: FilterKey, value: string) => {
    setFilters({ ...filters, [key]: value });
    setSelected(new Set());
    setShown(PAGE_SIZE);
  };
  const filterSelect = (key: FilterKey, label: string, choices: Array<readonly [string, string]>) => (
    <Field label={label}>
      <select value={filters[key]} onChange={(event) => setFilter(key, event.target.value)}>
        <option value="">All</option>
        {choices.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );

  const apply = async (patch: Omit<AdminContentBulkPatch, 'itemIds'>) => {
    const ids = [...selected];
    const done = await run(async () => {
      for (let i = 0; i < ids.length; i += BULK_LIMIT) {
        await adminApi.updateContent({ itemIds: ids.slice(i, i + BULK_LIMIT), ...patch });
      }
    });
    if (done) setSelected(new Set());
    onChanged();
  };

  const setOverride = async (contentId: string, profileId: string, decision: OverrideDecision | '') => {
    await run(() =>
      decision === ''
        ? adminApi.removeOverride(profileId, contentId)
        : adminApi.setOverride({ profileId, contentId, decision }),
    );
    onChanged();
  };

  const allSelected = visible.length > 0 && visible.every((item) => selected.has(item.id));
  return (
    <>
      <section className="panel library-filters">
        <Field label="Search">
          <input type="search" value={filters.q} onChange={(event) => setFilter('q', event.target.value)} />
        </Field>
        {filterSelect('wing', 'Wing', WINGS.map((wing) => [wing, WING_COPY[wing].title]))}
        {filterSelect('pack', 'Pack', options.pack.map((pack) => [pack, pack]))}
        {filterSelect(
          'itemType',
          'Kind',
          options.itemType.map((type) => [type, ITEM_TYPE_LABELS[type as keyof typeof ITEM_TYPE_LABELS]]),
        )}
        {filterSelect('genre', 'Genre', options.genre.map((genre) => [genre, genreLabel(genre)]))}
        {filterSelect('input', 'Works with', INPUT_MODES.map((mode) => [mode, INPUT_LABELS[mode]]))}
        {filterSelect('licenseSpdx', 'License', options.licenseSpdx.map((license) => [license, license]))}
      </section>

      <div className="choice">
        <Check
          checked={allSelected}
          onChange={(checked) => setSelected(new Set(checked ? visible.map((item) => item.id) : []))}
        >
          Select all {visible.length}
        </Check>
        <span role="status">{selected.size > 0 && `${selected.size} selected`}</span>
      </div>
      {selected.size > 0 && <BulkEditor busy={busy} onApply={(patch) => void apply(patch)} />}
      <ErrorText>{error}</ErrorText>

      <ul className="stack-list">
        {visible.slice(0, shown).map((item) => (
          <li key={item.id} className="panel library-item">
            <Check
              checked={selected.has(item.id)}
              onChange={(checked) => {
                const next = new Set(selected);
                if (checked) next.add(item.id);
                else next.delete(item.id);
                setSelected(next);
              }}
            >
              <strong>{item.title}</strong> {!item.isEnabledGlobal && <em>Off for everyone</em>}
            </Check>
            <p className="hint">
              {WING_COPY[item.wing].title} · {item.pack} · ages {item.minAge}–{item.maxAge} ·{' '}
              {item.accessLevelDefault} · {item.licenseSpdx}
            </p>
            <div className="row">
              {profiles.map((profile) => (
                <Field key={profile.id} label={profile.name}>
                  <select
                    disabled={busy}
                    aria-label={`${item.title} for ${profile.name}`}
                    value={overrides.get(overrideKey(profile.id, item.id)) ?? ''}
                    onChange={(event) =>
                      void setOverride(item.id, profile.id, event.target.value as OverrideDecision | '')
                    }
                  >
                    <option value="">Follow rules</option>
                    <option value="allow">Allow</option>
                    <option value="block">Block</option>
                  </select>
                </Field>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {visible.length === 0 && <p>Nothing matches these filters.</p>}
      {visible.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE_SIZE)}>
          Show more
        </button>
      )}
    </>
  );
}

interface BulkEditorProps {
  busy: boolean;
  onApply: (patch: Omit<AdminContentBulkPatch, 'itemIds'>) => void;
}

/** Ages covered by whole tiers. The oldest tier has no upper end, and 18 is the most the server takes. */
const tierAges = (tier: AgeTier) => ({
  ageTiers: [tier],
  minAge: AGE_TIER_INFO[tier].minAge,
  maxAge: AGE_TIER_INFO[tier].maxAge ?? 18,
});

function BulkEditor({ busy, onApply }: BulkEditorProps) {
  const [genre, setGenre] = useState('');
  return (
    <section className="panel" aria-label="Change selected">
      <div className="row">
        <button type="button" disabled={busy} onClick={() => onApply({ isEnabledGlobal: true })}>
          Turn on
        </button>
        <button type="button" disabled={busy} onClick={() => onApply({ isEnabledGlobal: false })}>
          Turn off for everyone
        </button>
      </div>
      <div className="row">
        <BulkSelect
          label="Set ages"
          disabled={busy}
          options={AGE_TIERS.map((tier) => [String(tier), AGE_TIER_INFO[tier].range])}
          onPick={(value) => onApply(tierAges(Number(value) as AgeTier))}
        />
        <BulkSelect
          label="Set access level"
          disabled={busy}
          options={ACCESS_LEVELS.map((level) => [level, level])}
          onPick={(value) => onApply({ accessLevelDefault: ACCESS_LEVELS.find((level) => level === value) })}
        />
        <BulkSelect
          label="Set input"
          disabled={busy}
          options={[
            ['touch,mouse', 'Touch and mouse'],
            ['mouse', 'Mouse only'],
            ['keyboard', 'Keyboard only'],
            ['mouse,keyboard', 'Mouse and keyboard'],
            ['touch,mouse,keyboard', 'All three'],
          ]}
          onPick={(value) => onApply({ inputModes: INPUT_MODES.filter((mode) => value.split(',').includes(mode)) })}
        />
      </div>
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          onApply({ genre: genre.trim() || null });
        }}
      >
        <Field label="Genre">
          <input maxLength={64} value={genre} onChange={(event) => setGenre(event.target.value)} />
        </Field>
        <button type="submit" disabled={busy}>
          Set genre
        </button>
      </form>
    </section>
  );
}

interface BulkSelectProps {
  label: string;
  disabled: boolean;
  options: Array<readonly [value: string, label: string]>;
  onPick: (value: string) => void;
}

/** Applies as soon as something is picked, then returns to its prompt. */
function BulkSelect({ label, disabled, options, onPick }: BulkSelectProps) {
  return (
    <Field label={label}>
      <select disabled={disabled} value="" onChange={(event) => onPick(event.target.value)}>
        <option value="" disabled>
          Choose…
        </option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}
