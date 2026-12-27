import type { CreditsResponse } from '@kidnet/shared';
import { api, orWhenMissing } from '../api.js';
import { ErrorText } from '../components/ui.js';
import { useLoadable } from '../hooks.js';
import { WING_COPY } from '../lib/wings.js';
import { linkTo } from '../navigation.js';

const loadCredits = (signal?: AbortSignal) =>
  orWhenMissing(api.credits(signal), { entries: [] } satisfies CreditsResponse);

export function Credits() {
  const { data, error } = useLoadable(loadCredits);
  return (
    <main className="page">
      <h1>Credits</h1>
      <p className="lead">KidNet is built from work that generous people shared with everyone.</p>
      <ErrorText>{error}</ErrorText>
      {data?.entries.length === 0 && (
        <section className="empty">
          <p>No content packs are installed yet. Their makers and licenses will be listed here.</p>
        </section>
      )}
      <ul className="credits">
        {data?.entries.map((entry) => (
          <li key={`${entry.kind}:${entry.id}`} className="panel">
            <h2>{entry.title}</h2>
            <p>
              {entry.kind === 'pack' ? 'Content pack' : entry.wing ? WING_COPY[entry.wing].title : 'Activity'} ·{' '}
              {entry.license} ({entry.licenseSpdx})
            </p>
            {entry.attribution && <p>{entry.attribution}</p>}
            {/* Plain text: KidNet has no way to open an internet address. */}
            {entry.sourceUrl && <p className="mono">{entry.sourceUrl}</p>}
          </li>
        ))}
      </ul>
      <a {...linkTo('/')}>Back to Home</a>
    </main>
  );
}
