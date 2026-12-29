import type { CatalogItem, CatalogQueryInput, CatalogResponse, ChildSession, ItemType, Wing } from '@kidnet/shared';
import { useCallback, useMemo, useRef, useState } from 'react';
import { api, isMissing, messageOf, orWhenMissing } from '../api.js';
import { WingArt } from '../components/Art.js';
import { ItemTile, Shelf, type ItemActions } from '../components/ItemTile.js';
import { Check, ErrorText } from '../components/ui.js';
import { kidnetNow, useDebounced, useLoadable, type LiveSession } from '../hooks.js';
import {
  EMPTY_CATALOG,
  addRecent,
  catalogUrl,
  featuredToday,
  genreLabel,
  launchPath,
  readRecent,
} from '../lib/catalog.js';
import { localParts } from '../lib/time.js';
import { ITEM_TYPE_LABELS, WING_COPY } from '../lib/wings.js';
import { linkTo, navigate, useSearchQuery } from '../navigation.js';

const PAGE_SIZE = 48;

interface KidPageProps {
  me: ChildSession;
  session: LiveSession;
  timezone: string;
}

/** A catalog this KidNet cannot serve yet reads as an empty one. */
function useCatalog(query: CatalogQueryInput) {
  const url = catalogUrl(query);
  const load = useCallback(
    (signal?: AbortSignal): Promise<CatalogResponse> => {
      const params = Object.fromEntries(new URL(url, window.location.origin).searchParams);
      return orWhenMissing(api.catalog(params as CatalogQueryInput, signal), EMPTY_CATALOG);
    },
    [url],
  );
  return useLoadable(load);
}

function useItemActions({ me, session }: KidPageProps) {
  const profileId = me.profile.id;
  const { reportLaunch } = session;
  // Hearts change at once; reset when switching profiles and ignore out-of-order errors.
  const [heartsState, setHeartsState] = useState<{
    profileId: string;
    values: ReadonlyMap<string, boolean>;
  }>(() => ({ profileId, values: new Map() }));
  const toggleSeqRef = useRef(new Map<string, number>());
  const [error, setError] = useState<string | null>(null);

  const actions = useMemo<ItemActions>(() => {
    const hearts = heartsState.profileId === profileId ? heartsState.values : null;
    const isFavorite = (item: CatalogItem) => hearts?.get(item.id) ?? item.isFavorite;
    const setHeart = (id: string, value: boolean) =>
      setHeartsState((current) => {
        const base = current.profileId === profileId ? current.values : new Map<string, boolean>();
        return { profileId, values: new Map(base).set(id, value) };
      });
    return {
      isFavorite,
      onToggleFavorite: (item) => {
        const next = !isFavorite(item);
        const seqKey = `${profileId}|${item.id}`;
        const seq = (toggleSeqRef.current.get(seqKey) ?? 0) + 1;
        toggleSeqRef.current.set(seqKey, seq);
        setHeart(item.id, next);
        setError(null);
        api.setFavorite(item.id, next).catch((reason: unknown) => {
          if (toggleSeqRef.current.get(seqKey) !== seq) return;
          setHeart(item.id, !next);
          setError(isMissing(reason) ? 'Favorites are not ready on this KidNet yet.' : messageOf(reason));
        });
      },
      onLaunch: (item) => {
        addRecent(window.localStorage, profileId, item.id);
        reportLaunch(item.wing, item.id);
        const target = launchPath(item);
        if (item.itemType === 'story_book') navigate(target);
        else window.location.assign(target);
      },
    };
  }, [heartsState, profileId, reportLaunch]);
  return { actions, error };
}

function useShelves(items: readonly CatalogItem[], { me, session, timezone }: KidPageProps, actions: ItemActions) {
  const profileId = me.profile.id;
  // The clock ticks every second in development, so shelves depend on the date alone.
  const [openedAt] = useState(() => Date.now());
  const { date } = localParts(kidnetNow(session, openedAt), timezone);
  return useMemo(() => {
    const byId = new Map(items.map((item) => [item.id, item]));
    return {
      favorites: items.filter(actions.isFavorite),
      recent: readRecent(window.localStorage, profileId).flatMap((id) => byId.get(id) ?? []),
      featured: featuredToday(items, date, profileId),
    };
  }, [items, actions, date, profileId]);
}

function SurpriseButton({ onLaunch }: { onLaunch: (item: CatalogItem) => void }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const pick = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const item = await api.surprise();
      onLaunch(item);
    } catch (reason) {
      setNotice(isMissing(reason) ? 'No surprises are ready yet — check back soon!' : messageOf(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="surprise-bar">
      <button
        type="button"
        className="primary surprise-btn"
        aria-label="Surprise Me!"
        disabled={busy}
        onClick={() => void pick()}
      >
        <span aria-hidden="true">✨</span> Surprise Me!
      </button>
      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}

export function KidHome(props: KidPageProps) {
  const { me } = props;
  const catalog = useCatalog({});
  const { actions, error } = useItemActions(props);
  const shelves = useShelves(catalog.data?.items ?? EMPTY_CATALOG.items, props, actions);

  return (
    <main className="page">
      <div className="section-head">
        <h1>Hi, {me.profile.name}! Where to?</h1>
        {me.profile.enabledWings.length > 0 && <SurpriseButton onLaunch={actions.onLaunch} />}
      </div>
      <ul className="doors">
        {me.profile.enabledWings.map((wing) => (
          <li key={wing}>
            <a className={`door wing-${wing}`} {...linkTo(`/wing/${wing}`)}>
              <WingArt wing={wing} />
              <strong>{WING_COPY[wing].title}</strong>
              <span>{WING_COPY[wing].summary}</span>
            </a>
          </li>
        ))}
      </ul>
      {me.profile.enabledWings.length === 0 && (
        <p className="lead">No wings are open for you yet. Ask a grown-up to open one.</p>
      )}
      <ErrorText>{error ?? catalog.error}</ErrorText>
      <Shelf title="Your favorites" items={shelves.favorites} actions={actions} />
      <Shelf title="Recently played" items={shelves.recent} actions={actions} />
      <Shelf title="Featured today" items={shelves.featured} actions={actions} />
    </main>
  );
}

/** Results from every wing the child may use. The words come from the search box in the top bar. */
export function SearchPage(props: KidPageProps) {
  const q = useSearchQuery().trim().slice(0, 120);
  const results = useCatalog({ q });
  const { actions, error } = useItemActions(props);
  // A new search starts from its first page again.
  const [more, setMore] = useState({ q, shown: PAGE_SIZE });
  const shown = more.q === q ? more.shown : PAGE_SIZE;
  const items = results.data?.items ?? [];

  return (
    <main className="page">
      <h1>{q === '' ? 'Everything on KidNet' : `Search: ${q}`}</h1>
      <ErrorText>{error ?? results.error}</ErrorText>
      {results.data && (
        <section className="shelf">
          <h2 aria-live="polite">Found ({items.length})</h2>
          {items.length === 0 && <p className="lead">Nothing matches. Try another word.</p>}
          <ul className="tiles">
            {items.slice(0, shown).map((item) => (
              <ItemTile key={item.id} item={item} actions={actions} />
            ))}
          </ul>
          {items.length > shown && (
            <button type="button" onClick={() => setMore({ q, shown: shown + PAGE_SIZE })}>
              Show more
            </button>
          )}
        </section>
      )}
    </main>
  );
}

const EMPTY_COPY: Record<Wing, string> = {
  explore: 'The trails are being mapped. New places to visit will appear here.',
  learn: 'The shelves are being stocked. Books and labs will appear here.',
  play: 'The toy box is being unpacked. Games will appear here.',
  create: 'The studios are being painted. Art and music tools will appear here.',
};

export function WingPage({ wing, ...props }: KidPageProps & { wing: Wing }) {
  const [search, setSearch] = useState('');
  const [genre, setGenre] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<ItemType | ''>('');
  const [touchOnly, setTouchOnly] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [shown, setShown] = useState(PAGE_SIZE);
  const q = useDebounced(search.trim(), 200);

  // The whole wing fills the shelves and chips; the second query follows the filters.
  const all = useCatalog({ wing });
  const results = useCatalog({
    wing,
    touchOnly,
    ...(genre !== null && { genre }),
    ...(runtime !== '' && { runtime }),
    ...(q !== '' && { q }),
  });
  const { actions, error } = useItemActions(props);
  const shelves = useShelves(all.data?.items ?? EMPTY_CATALOG.items, props, actions);

  const isFiltered = q !== '' || genre !== null || runtime !== '';
  const items = results.data?.items ?? [];
  const isEmptyWing = all.data?.items.length === 0;

  return (
    <main className="page">
      <header className={`wing-header wing-${wing}`}>
        <div>
          <h1>{WING_COPY[wing].title}</h1>
          <p>{WING_COPY[wing].summary}</p>
        </div>
        <WingArt wing={wing} />
      </header>
      {wing === 'explore' && <SurpriseButton onLaunch={actions.onLaunch} />}
      <ErrorText>{error ?? all.error ?? results.error}</ErrorText>

      {isEmptyWing && (
        <section className="empty">
          <p className="lead">{EMPTY_COPY[wing]}</p>
        </section>
      )}

      {all.data && !isEmptyWing && (
        <>
          <form className="filters" role="search" onSubmit={(event) => event.preventDefault()}>
            <input
              type="search"
              aria-label={`Search ${WING_COPY[wing].title}`}
              placeholder={`Search ${WING_COPY[wing].title}`}
              maxLength={120}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setShown(PAGE_SIZE);
              }}
            />
            <Check
              checked={touchOnly}
              onChange={(checked) => {
                setTouchOnly(checked);
                setShown(PAGE_SIZE);
              }}
            >
              Touch Friendly
            </Check>
            {all.data.availableRuntimes.length > 1 && (
              <select
                aria-label="Kind"
                value={runtime}
                onChange={(event) => {
                  setRuntime(event.target.value as ItemType | '');
                  setShown(PAGE_SIZE);
                }}
              >
                <option value="">Every kind</option>
                {all.data.availableRuntimes.map((type) => (
                  <option key={type} value={type}>
                    {ITEM_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            )}
          </form>
          {all.data.availableGenres.length > 0 && (
            <div className="chips" role="group" aria-label="Genre">
              {[null, ...all.data.availableGenres].map((name) => (
                <button
                  key={name ?? ''}
                  type="button"
                  aria-pressed={genre === name}
                  onClick={() => {
                    setGenre(name);
                    setShown(PAGE_SIZE);
                  }}
                >
                  {name === null ? 'All' : genreLabel(name)}
                </button>
              ))}
            </div>
          )}

          {!isFiltered && (
            <>
              <Shelf title="Your favorites" items={shelves.favorites} actions={actions} />
              <Shelf title="Recently played" items={shelves.recent} actions={actions} />
              <Shelf title="Featured today" items={shelves.featured} actions={actions} />
            </>
          )}

          {results.data && (
            <section className="shelf">
              <h2 aria-live="polite">
                {isFiltered ? 'Found' : 'Everything'} ({items.length})
              </h2>
              {items.length === 0 && (
                <p className="lead">
                  Nothing matches. Try another word{touchOnly ? ', or turn off Touch Friendly' : ''}.
                </p>
              )}
              <ul className="tiles">
                {items.slice(0, shown).map((item) => (
                  <ItemTile key={item.id} item={item} actions={actions} />
                ))}
              </ul>
              {items.length > shown && (
                <button type="button" onClick={() => setShown(shown + PAGE_SIZE)}>
                  Show more
                </button>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
