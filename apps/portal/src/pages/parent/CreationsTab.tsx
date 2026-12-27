import { STUDIO_KINDS, type ChildProfile, type StudioKind } from '@kidnet/shared';
import { useCallback, useMemo, useState } from 'react';
import {
  adminApi,
  orWhenMissing,
  type AdminFridgeItem,
  type AdminGazetteArticle,
  type CreationExport,
  type GazetteStatus,
  type HouseholdCreation,
} from '../../api.js';
import { ErrorText, Field } from '../../components/ui.js';
import { useLoadable, useSubmission } from '../../hooks.js';

const STUDIO_LABELS: Record<StudioKind, string> = {
  paint: 'Paint',
  pixel: 'Pixel Art',
  flipbook: 'Flipbook',
  comic: 'Comic',
  beat_lab: 'Beat Lab',
  story: 'Story Book',
};

const FRIDGE_KIND_LABELS: Record<AdminFridgeItem['kind'], string> = {
  magnet_word: 'Word magnet',
  sticker: 'Sticker',
  note: 'Note',
  creation_pin: 'Pinned creation',
};

const GAZETTE_STATUS_LABELS: Record<GazetteStatus, string> = {
  pending: 'Waiting for approval',
  published: 'Published',
  archived: 'Archived',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadJson(detail: CreationExport): void {
  const blob = new Blob([JSON.stringify(detail, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = detail.export.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function describeFridgeItem(item: AdminFridgeItem): string {
  if (item.kind === 'magnet_word' || item.kind === 'note') {
    return typeof item.payload.text === 'string' ? item.payload.text : '';
  }
  if (item.kind === 'sticker') {
    return typeof item.payload.stickerKey === 'string' ? item.payload.stickerKey : 'Sticker';
  }
  return typeof item.payload.title === 'string' ? item.payload.title : 'Untitled creation';
}

interface LoadedData {
  profiles: ChildProfile[];
  creations: HouseholdCreation[];
  fridge: AdminFridgeItem[];
  gazette: AdminGazetteArticle[];
}

export function CreationsTab() {
  const [profileFilter, setProfileFilter] = useState('');
  const [studioFilter, setStudioFilter] = useState<StudioKind | ''>('');
  const [gazetteFilter, setGazetteFilter] = useState<GazetteStatus | ''>('pending');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearFridge, setConfirmClearFridge] = useState(false);
  const [confirmDeleteArticleId, setConfirmDeleteArticleId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<CreationExport | null>(null);
  const action = useSubmission();

  const load = useCallback(async (signal?: AbortSignal): Promise<LoadedData> => {
    const [{ profiles }, { creations }, { items: fridge }, { articles: gazette }] = await Promise.all([
      adminApi.profiles(signal),
      orWhenMissing(adminApi.creations({}, signal), { creations: [] }),
      orWhenMissing(adminApi.fridge(signal), { items: [] }),
      orWhenMissing(adminApi.gazette(undefined, signal), { articles: [] }),
    ]);
    return { profiles, creations, fridge, gazette };
  }, []);

  const { data, error, refresh } = useLoadable(load);

  const visibleCreations = useMemo(() => {
    if (!data) return [];
    return data.creations.filter(
      (item) =>
        (profileFilter === '' || item.child.id === profileFilter) &&
        (studioFilter === '' || item.studioKind === studioFilter),
    );
  }, [data, profileFilter, studioFilter]);

  const visibleGazette = useMemo(() => {
    if (!data) return [];
    return data.gazette.filter((article) => gazetteFilter === '' || article.status === gazetteFilter);
  }, [data, gazetteFilter]);

  const pendingCount = useMemo(
    () => (data ? data.gazette.filter((article) => article.status === 'pending').length : 0),
    [data],
  );

  const inspectCreation = async (id: string) => {
    await action.run(async () => {
      setInspected(await adminApi.creationDetail(id));
    });
  };

  const deleteCreation = async (id: string) => {
    const done = await action.run(async () => {
      await adminApi.deleteCreation(id);
    });
    if (done) {
      setConfirmDeleteId(null);
      if (inspected?.id === id) setInspected(null);
      refresh();
    }
  };

  const removeFridgeItem = async (id: string) => {
    const done = await action.run(async () => {
      await adminApi.deleteFridgeItem(id);
    });
    if (done) refresh();
  };

  const clearFridge = async () => {
    const done = await action.run(async () => {
      await adminApi.clearFridge();
    });
    if (done) {
      setConfirmClearFridge(false);
      refresh();
    }
  };

  const moderateArticle = async (id: string, decision: 'approve' | 'archive' | 'delete') => {
    const done = await action.run(async () => {
      if (decision === 'approve') await adminApi.approveGazette(id);
      else if (decision === 'archive') await adminApi.archiveGazette(id);
      else await adminApi.deleteGazette(id);
    });
    if (done) {
      setConfirmDeleteArticleId(null);
      refresh();
    }
  };

  return (
    <>
      <div className="section-head">
        <h2>Creations Gallery</h2>
        <button type="button" onClick={refresh}>
          Refresh
        </button>
      </div>
      <ErrorText>{error ?? action.error}</ErrorText>

      {data && data.creations.length === 0 && (
        <section className="empty">
          <p className="lead">No creations yet.</p>
          <p>
            Drawings, flipbooks, comics, beats and stories made in the Create Wing will show up here. You can
            preview, export, or remove them.
          </p>
        </section>
      )}

      {data && data.creations.length > 0 && (
        <>
          <section className="panel library-filters" aria-label="Filter creations">
            <Field label="Child">
              <select value={profileFilter} onChange={(event) => setProfileFilter(event.target.value)}>
                <option value="">All children</option>
                {data.profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Studio">
              <select
                value={studioFilter}
                onChange={(event) => setStudioFilter(event.target.value as StudioKind | '')}
              >
                <option value="">All studios</option>
                {STUDIO_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {STUDIO_LABELS[kind]}
                  </option>
                ))}
              </select>
            </Field>
          </section>

          {visibleCreations.length === 0 ? (
            <p className="hint">No creations match these filters.</p>
          ) : (
            <ul className="creations-grid">
              {visibleCreations.map((creation) => (
                <li key={creation.id} className="panel creation-card" aria-label={creation.title}>
                  {creation.thumbnailUrl && (
                    <img
                      className="creation-thumb"
                      src={`${creation.thumbnailUrl}?v=${Date.parse(creation.updatedAt)}`}
                      alt={`${creation.title} preview`}
                      loading="lazy"
                    />
                  )}
                  <div className="stack">
                    <h3>{creation.title}</h3>
                    <p className="hint">
                      {creation.child.name} · {STUDIO_LABELS[creation.studioKind]} · {formatBytes(creation.sizeBytes)}
                      {creation.isPinnedFridge ? ' · Pinned on Fridge' : ''}
                    </p>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      disabled={action.busy}
                      onClick={() => void inspectCreation(creation.id)}
                    >
                      View &amp; Export
                    </button>
                    {confirmDeleteId === creation.id ? (
                      <>
                        <button
                          type="button"
                          className="danger"
                          disabled={action.busy}
                          onClick={() => void deleteCreation(creation.id)}
                        >
                          Confirm delete
                        </button>
                        <button type="button" disabled={action.busy} onClick={() => setConfirmDeleteId(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={action.busy}
                        onClick={() => setConfirmDeleteId(creation.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {inspected && (
            <section className="panel" aria-label={`Export ${inspected.title}`}>
              <div className="section-head">
                <h3>
                  {inspected.title} ({inspected.child.name})
                </h3>
                <button type="button" className="primary" onClick={() => downloadJson(inspected)}>
                  Download JSON
                </button>
                <button type="button" onClick={() => setInspected(null)}>
                  Close
                </button>
              </div>
              <p className="hint">
                File name: <span className="mono">{inspected.export.fileName}</span>
              </p>
              <pre>{JSON.stringify(inspected.data, null, 2).slice(0, 4000)}</pre>
            </section>
          )}
        </>
      )}

      {/* --- The Family Fridge Moderation -------------------------------------------------- */}

      <section className="stack" aria-labelledby="fridge-mod-title">
        <div className="section-head">
          <h2 id="fridge-mod-title">The Family Fridge</h2>
          {data && data.fridge.length > 0 && (
            confirmClearFridge ? (
              <div className="row">
                <button
                  type="button"
                  className="danger"
                  disabled={action.busy}
                  onClick={() => void clearFridge()}
                >
                  Confirm clear fridge
                </button>
                <button type="button" disabled={action.busy} onClick={() => setConfirmClearFridge(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={action.busy}
                onClick={() => setConfirmClearFridge(true)}
              >
                Clear Fridge
              </button>
            )
          )}
        </div>
        {data && data.fridge.length === 0 && (
          <section className="panel">
            <p className="hint">The Family Fridge is clear.</p>
          </section>
        )}
        {data && data.fridge.length > 0 && (
          <ul className="stack">
            {data.fridge.map((item) => (
              <li key={item.id} className="panel list-card" aria-label={`Fridge item: ${describeFridgeItem(item)}`}>
                {item.thumbnailUrl ? (
                  <img className="fridge-item-thumb" src={item.thumbnailUrl} alt="" loading="lazy" />
                ) : (
                  <span className="badge">{FRIDGE_KIND_LABELS[item.kind]}</span>
                )}
                <div className="stack">
                  <strong>{describeFridgeItem(item)}</strong>
                  <span className="hint">
                    {FRIDGE_KIND_LABELS[item.kind]} · {item.authorName ?? 'Grown-up'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={action.busy}
                  onClick={() => void removeFridgeItem(item.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --- The Daily Acorn Moderation ---------------------------------------------------- */}

      <section className="stack" aria-labelledby="acorn-mod-title">
        <div className="section-head">
          <h2 id="acorn-mod-title">
            The Daily Acorn{pendingCount > 0 ? ` (${pendingCount} waiting)` : ''}
          </h2>
          <Field label="Status">
            <select
              aria-label="Daily Acorn status"
              value={gazetteFilter}
              onChange={(event) => setGazetteFilter(event.target.value as GazetteStatus | '')}
            >
              <option value="pending">Pending ({pendingCount})</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
              <option value="">All</option>
            </select>
          </Field>
        </div>

        {data && visibleGazette.length === 0 && (
          <section className="panel">
            <p className="hint">
              {gazetteFilter === 'pending'
                ? 'No stories waiting for approval.'
                : 'No Daily Acorn articles in this view.'}
            </p>
          </section>
        )}

        {data && visibleGazette.length > 0 && (
          <ul className="stack">
            {visibleGazette.map((article) => (
              <li key={article.id} className="panel" aria-label={article.title}>
                <div className="section-head">
                  <h3>{article.title}</h3>
                  <span className={`status status-${article.status === 'published' ? 'approved' : article.status}`}>
                    {GAZETTE_STATUS_LABELS[article.status]}
                  </span>
                </div>
                <p className="hint">
                  By {article.authorLabel} · {article.issueDate}
                </p>
                <p className="gazette-body">{article.bodyMd}</p>
                <div className="row">
                  {article.status !== 'published' && (
                    <button
                      type="button"
                      className="primary"
                      disabled={action.busy}
                      onClick={() => void moderateArticle(article.id, 'approve')}
                    >
                      Approve
                    </button>
                  )}
                  {article.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={action.busy}
                      onClick={() => void moderateArticle(article.id, 'archive')}
                    >
                      Archive
                    </button>
                  )}
                  {confirmDeleteArticleId === article.id ? (
                    <>
                      <button
                        type="button"
                        className="danger"
                        disabled={action.busy}
                        onClick={() => void moderateArticle(article.id, 'delete')}
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        disabled={action.busy}
                        onClick={() => setConfirmDeleteArticleId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={action.busy}
                      onClick={() => setConfirmDeleteArticleId(article.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
