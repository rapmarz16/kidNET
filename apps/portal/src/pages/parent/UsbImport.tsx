import { ACCESS_LEVELS, AGE_TIERS, AGE_TIER_INFO, INPUT_MODES, WINGS, type InputMode, type Wing } from '@kidnet/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi, messageOf } from '../../api.js';
import { Check, ErrorText, Field, SubmissionError } from '../../components/ui.js';
import { useLoadable, useSubmission } from '../../hooks.js';
import {
  INPUT_MODE_LABELS,
  audienceProblem,
  audienceRules,
  byoDrafts,
  byoInstallBody,
  byoProblem,
  defaultAudience,
  formatBytes,
  resolvePreviewShellUrl,
  selectedBytes,
  toggleInputMode,
  withTiers,
  type AudienceDraft,
  type ByoDraft,
  type ByoFile,
  type ByoInspection,
  type KidpackInspection,
  type UsbIssue,
  type UsbTarget,
  type ZimInspection,
} from '../../lib/phase6.js';
import { ITEM_TYPE_LABELS, WING_COPY } from '../../lib/wings.js';

const PAGE_SIZE = 50;

interface UsbImportProps {
  target: UsbTarget;
  onClose: () => void;
  /** Called with a sentence that says what was installed. */
  onInstalled: (message: string) => void;
}

/** Inspects one file or folder on the drive and offers the matching way to install it. */
export function UsbImport({ target, onClose, onInstalled }: UsbImportProps) {
  const { drive, path } = target;
  const [allowPersonal, setAllowPersonal] = useState(false);
  const load = useCallback(
    async (signal?: AbortSignal) => ({
      allowPersonal,
      report: await adminApi.usbInspect(
        { drive, path, ...(allowPersonal && { allowPersonalNonCommercial: true }) },
        signal,
      ),
    }),
    [drive, path, allowPersonal],
  );
  const { data, error } = useLoadable(load);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The result opens below a possibly long file list.
  useEffect(() => {
    headingRef.current?.scrollIntoView({ block: 'nearest' });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="panel usb-import" aria-label="Inspect and install">
      <div className="section-head">
        <h3 ref={headingRef} tabIndex={-1}>
          Inspecting <span className="mono">/{path}</span>
        </h3>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p role="status">Checking… Large files can take a minute.</p>}
      {data?.report.kind === 'kidpack' && (
        <KidpackInstaller
          report={data.report}
          // An answer for the other setting must not unlock the button.
          isCurrent={data.allowPersonal === allowPersonal && !error}
          allowPersonal={allowPersonal}
          onAllowPersonal={setAllowPersonal}
          onInstalled={onInstalled}
        />
      )}
      {data?.report.kind === 'zim' && <ZimInstaller report={data.report} onInstalled={onInstalled} />}
      {data?.report.kind === 'byo' && <ByoInstaller report={data.report} onInstalled={onInstalled} />}
    </section>
  );
}

function SpaceNeeded({ report }: { report: KidpackInspection | ZimInspection }) {
  return (
    <>
      <dt>Space needed</dt>
      <dd>
        {formatBytes(report.requiredBytes)} of {formatBytes(report.freeBytes)} free
        {!report.hasSpace && <span className="error"> — not enough space</span>}
      </dd>
    </>
  );
}

function Issues({ issues }: { issues: UsbIssue[] }) {
  if (issues.length === 0) return <p className="success">All checks passed.</p>;
  return (
    <ul className="issues" aria-label="Problems found">
      {issues.map((issue, index) => (
        <li key={index} className={`issue-${issue.severity}`}>
          <strong>{issue.severity === 'error' ? 'Error' : 'Warning'}:</strong> {issue.message}
          {issue.file && <span className="mono"> {issue.file}</span>}
        </li>
      ))}
    </ul>
  );
}

interface KidpackInstallerProps {
  report: KidpackInspection;
  isCurrent: boolean;
  allowPersonal: boolean;
  onAllowPersonal: (allow: boolean) => void;
  onInstalled: (message: string) => void;
}

function KidpackInstaller({ report, isCurrent, allowPersonal, onAllowPersonal, onInstalled }: KidpackInstallerProps) {
  const { pack, items, drive, path } = report;
  const form = useSubmission();

  const install = () =>
    form.run(async () => {
      const done = await adminApi.usbInstallKidpack({
        drive,
        path,
        ...(allowPersonal && { allowPersonalNonCommercial: true }),
      });
      onInstalled(`Installed ${done.title} with ${done.itemCount} ${done.itemCount === 1 ? 'activity' : 'activities'}.`);
    });

  return (
    <>
      <dl>
        <dt>Pack</dt>
        <dd>
          <strong>{pack.title}</strong>
        </dd>
        <dt>Version</dt>
        <dd>{pack.version}</dd>
        <dt>License</dt>
        <dd>{pack.license}</dd>
        {pack.attribution && (
          <>
            <dt>Made by</dt>
            <dd>{pack.attribution}</dd>
          </>
        )}
        <dt>Activities</dt>
        <dd>{pack.itemCount}</dd>
        <SpaceNeeded report={report} />
      </dl>
      {items.length > 0 && (
        <details>
          <summary>What’s inside</summary>
          <ul className="stack">
            {items.map((item) => (
              <li key={item.slug}>
                <strong>{item.title}</strong>
                <p className="hint">
                  {WING_COPY[item.wing]?.title ?? item.wing} · {ITEM_TYPE_LABELS[item.type] ?? item.type} · ages{' '}
                  {item.minAge}–{item.maxAge} · {item.licenseSpdx}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Issues issues={report.issues} />
      <Check checked={allowPersonal} disabled={form.busy} onChange={onAllowPersonal}>
        Allow licenses for personal, non-commercial use only
      </Check>
      <SubmissionError form={form} />
      <button
        type="button"
        className="primary"
        disabled={form.busy || !isCurrent || !report.canInstall}
        onClick={() => void install()}
      >
        {form.busy ? 'Installing…' : 'Verify & Install'}
      </button>
    </>
  );
}

interface AudienceFieldsProps {
  value: AudienceDraft;
  onChange: (value: AudienceDraft) => void;
}

function AudienceFields({ value, onChange }: AudienceFieldsProps) {
  return (
    <fieldset>
      <legend>Who it is for</legend>
      <div className="choice" role="group" aria-label="Age groups">
        {AGE_TIERS.map((tier) => (
          <Check
            key={tier}
            checked={value.ageTiers.includes(tier)}
            onChange={(checked) =>
              onChange(
                withTiers(value, checked ? [...value.ageTiers, tier] : value.ageTiers.filter((each) => each !== tier)),
              )
            }
          >
            {`Ages ${AGE_TIER_INFO[tier].range}`}
          </Check>
        ))}
      </div>
      <div className="form-grid">
        <Field label="Youngest age">
          <input
            inputMode="numeric"
            maxLength={2}
            value={value.minAge}
            onChange={(event) => onChange({ ...value, minAge: event.target.value })}
          />
        </Field>
        <Field label="Oldest age">
          <input
            inputMode="numeric"
            maxLength={2}
            value={value.maxAge}
            onChange={(event) => onChange({ ...value, maxAge: event.target.value })}
          />
        </Field>
        <Field label="Access level">
          <select
            value={value.accessLevel}
            onChange={(event) =>
              onChange({
                ...value,
                accessLevel: ACCESS_LEVELS.find((level) => level === event.target.value) ?? value.accessLevel,
              })
            }
          >
            {ACCESS_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </fieldset>
  );
}

function ZimInstaller({ report, onInstalled }: { report: ZimInspection; onInstalled: (message: string) => void }) {
  const [text, setText] = useState({ title: report.suggestedTitle, summary: '', license: '', attribution: '' });
  const [audience, setAudience] = useState(defaultAudience);
  const form = useSubmission();
  const problem = text.title.trim() === '' ? 'Give this encyclopedia a title.' : audienceProblem(audience);

  const textLimits: Record<keyof typeof text, number> = {
    title: 48,
    summary: 500,
    license: 200,
    attribution: 500,
  };
  const textField = (key: keyof typeof text, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <input
        maxLength={textLimits[key]}
        value={text[key]}
        onChange={(event) => setText({ ...text, [key]: event.target.value })}
      />
    </Field>
  );
  const install = () =>
    form.run(async () => {
      const filled = Object.fromEntries(
        (['summary', 'license', 'attribution'] as const)
          .map((key) => [key, text[key].trim()])
          .filter(([, value]) => value !== ''),
      );
      const title = text.title.trim();
      const { kiwixReloaded } = await adminApi.usbInstallZim({
        drive: report.drive,
        path: report.path,
        title,
        ...filled,
        ...audienceRules(audience),
      });
      onInstalled(
        `Installed ${title}.${kiwixReloaded ? '' : ' It opens once the encyclopedia service has restarted.'}`,
      );
    });

  return (
    <form
      className="editor"
      onSubmit={(event) => {
        event.preventDefault();
        void install();
      }}
    >
      <dl>
        <dt>File size</dt>
        <dd>{formatBytes(report.sizeBytes)}</dd>
        <SpaceNeeded report={report} />
        <dt>File check</dt>
        <dd>{report.validMagic ? 'A valid ZIM archive' : 'Not a ZIM archive'}</dd>
      </dl>
      {report.issues.length > 0 && <Issues issues={report.issues} />}
      <div className="form-grid">
        {textField('title', 'Title')}
        {textField('summary', 'Summary (optional)')}
        {textField('license', 'License (optional)', 'For example CC-BY-SA-4.0')}
        {textField('attribution', 'Attribution (optional)', 'Who made it')}
      </div>
      <AudienceFields value={audience} onChange={setAudience} />
      {report.canInstall && <ErrorText>{problem}</ErrorText>}
      <SubmissionError form={form} />
      <div className="row">
        <button type="submit" className="primary" disabled={form.busy || !report.canInstall || problem !== null}>
          {form.busy ? 'Installing…' : 'Install ZIM'}
        </button>
      </div>
    </form>
  );
}

interface InputModeChecksProps {
  label: string;
  value: readonly InputMode[];
  onToggle: (mode: InputMode, on: boolean) => void;
}

function InputModeChecks({ label, value, onToggle }: InputModeChecksProps) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {INPUT_MODES.map((mode) => (
        <Check key={mode} checked={value.includes(mode)} onChange={(on) => onToggle(mode, on)}>
          {INPUT_MODE_LABELS[mode]}
        </Check>
      ))}
    </div>
  );
}

function ByoInstaller({ report, onInstalled }: { report: ByoInspection; onInstalled: (message: string) => void }) {
  const { drive, freeBytes } = report;
  const [drafts, setDrafts] = useState(() => byoDrafts(report.files));
  const [audience, setAudience] = useState(defaultAudience);
  const [wing, setWing] = useState<Wing>('play');
  const [genre, setGenre] = useState('');
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);
  const form = useSubmission();

  if (drafts.length === 0) return <p>No .swf, .sb3, .tic or .wasm games were found here.</p>;

  const chosen = drafts.filter((draft) => draft.selected);
  const change = (path: string, next: Partial<ByoDraft>) =>
    setDrafts(drafts.map((draft) => (draft.file.path === path ? { ...draft, ...next } : draft)));
  // Too little space for every file still leaves room to install some of them.
  const isRefused = !report.canInstall && report.hasSpace;
  const problem = isRefused
    ? 'KidNet cannot install these files.'
    : byoProblem(drafts, audience, freeBytes);

  const install = () =>
    form.run(async () => {
      const { installedCount, packs } = await adminApi.usbInstallByo(
        byoInstallBody(drive, drafts, audience, { wing, genre }),
      );
      const packSummary = packs && packs.length > 1 ? ` across ${packs.length} packs` : '';
      onInstalled(`Installed ${installedCount} ${installedCount === 1 ? 'game' : 'games'}${packSummary}.`);
    });

  return (
    <form
      className="editor"
      onSubmit={(event) => {
        event.preventDefault();
        void install();
      }}
    >
      <div className="choice">
        <Check
          checked={chosen.length === drafts.length}
          onChange={(selected) => setDrafts(drafts.map((draft) => ({ ...draft, selected })))}
        >
          Select all {drafts.length}
        </Check>
        <span role="status">
          {chosen.length} selected · {formatBytes(selectedBytes(drafts))} of {formatBytes(freeBytes)} free
        </span>
      </div>
      <ul className="stack-list">
        {drafts.slice(0, shown).map((draft) => {
          const { file, selected, title, inputModes } = draft;
          const isPreviewing = previewing === file.path;
          return (
            <li key={file.path} className="byo-item" aria-label={file.name}>
              <div className="section-head">
                <Check checked={selected} onChange={(next) => change(file.path, { selected: next })}>
                  <span className="mono">{file.name}</span>
                </Check>
                <span className="hint">
                  {ITEM_TYPE_LABELS[file.itemType]} · {formatBytes(file.sizeBytes)}
                </span>
                <button
                  type="button"
                  aria-label={`${isPreviewing ? 'Close preview of' : 'Test Preview'} ${file.name}`}
                  aria-expanded={isPreviewing}
                  onClick={() => setPreviewing(isPreviewing ? null : file.path)}
                >
                  {isPreviewing ? 'Close preview' : 'Test Preview'}
                </button>
              </div>
              {isPreviewing && <Preview key={`${drive}:${file.path}`} drive={drive} file={file} />}
              {selected && (
                <div className="byo-fields">
                  <Field label="Title">
                    <input
                      maxLength={48}
                      value={title}
                      onChange={(event) => change(file.path, { title: event.target.value })}
                    />
                  </Field>
                  <InputModeChecks
                    label={`How ${file.name} is played`}
                    value={inputModes}
                    onToggle={(mode, on) => change(file.path, { inputModes: toggleInputMode(inputModes, mode, on) })}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {drafts.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE_SIZE)}>
          Show more
        </button>
      )}

      <h4>For every selected game</h4>
      <InputModeChecks
        label="How every selected game is played"
        value={INPUT_MODES.filter((mode) => chosen.length > 0 && chosen.every((each) => each.inputModes.includes(mode)))}
        onToggle={(mode, on) =>
          setDrafts(
            drafts.map((draft) =>
              draft.selected ? { ...draft, inputModes: toggleInputMode(draft.inputModes, mode, on) } : draft,
            ),
          )
        }
      />
      <div className="form-grid">
        <Field label="Wing">
          <select value={wing} onChange={(event) => setWing(WINGS.find((id) => id === event.target.value) ?? wing)}>
            {WINGS.map((id) => (
              <option key={id} value={id}>
                {WING_COPY[id].title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Genre (optional)">
          <input
            maxLength={40}
            placeholder="puzzle"
            value={genre}
            onChange={(event) => setGenre(event.target.value)}
          />
        </Field>
      </div>
      <AudienceFields value={audience} onChange={setAudience} />
      <ErrorText>{problem}</ErrorText>
      <SubmissionError form={form} />
      <div className="row">
        <button type="submit" className="primary" disabled={form.busy || problem !== null}>
          {form.busy ? 'Installing…' : 'Install Selected Games'}
        </button>
      </div>
    </form>
  );
}

interface PreviewStatus {
  status: 'loading' | 'ready' | 'no-engine' | 'error';
  message?: string;
  bytesReceived?: number;
}

function Preview({ drive, file }: { drive: string; file: ByoFile }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<PreviewStatus>({ status: 'loading' });
  const shellUrl = resolvePreviewShellUrl(file, drive);

  useEffect(() => {
    const controller = new AbortController();
    let sent = false;

    // Fetch raw BYO bytes in the caregiver UI (with session cookie) and transfer via postMessage
    // into the opaque-origin iframe (`sandbox="allow-scripts"`, no `allow-same-origin`).
    const gamePromise = adminApi.usbPreviewBytes({ drive, path: file.path }, controller.signal).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(messageOf(reason));
      return null;
    });

    const onMessage = (event: MessageEvent) => {
      const targetWindow = frameRef.current?.contentWindow;
      if (!targetWindow || event.source !== targetWindow || event.origin !== 'null') return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'kidnet-preview-ready' && !sent) {
        sent = true;
        const engine = typeof data.engine === 'string' ? data.engine : '';
        const requestedFiles = Array.isArray(data.engineFiles)
          ? data.engineFiles.filter((name): name is string => typeof name === 'string')
          : [];
        void (async () => {
          const game = await gamePromise;
          if (!game || controller.signal.aborted) return;
          const engineFiles: Array<{ name: string; contentType: string; buffer: ArrayBuffer }> = [];
          const transfer: Transferable[] = [game.buffer];
          for (const name of requestedFiles) {
            try {
              const asset = await adminApi.usbPreviewRuntimeBytes(`engines/${engine}/${name}`, controller.signal);
              if (controller.signal.aborted) return;
              engineFiles.push({ name, contentType: asset.contentType, buffer: asset.buffer });
              transfer.push(asset.buffer);
            } catch (reason) {
              if (!controller.signal.aborted) setError(messageOf(reason));
              return;
            }
          }
          if (controller.signal.aborted || frameRef.current?.contentWindow !== targetWindow) return;
          // Opaque-origin sandboxed iframes require '*' as targetOrigin; scoped to this iframe's Window.
          targetWindow.postMessage(
            {
              type: 'kidnet-preview-data',
              fileName: file.name,
              ext: file.ext,
              contentType: game.contentType,
              buffer: game.buffer,
              engineFiles,
            },
            '*',
            transfer,
          );
        })();
      } else if (data.type === 'kidnet-preview-status') {
        const nextStatus = data.status;
        if (nextStatus === 'ready' || nextStatus === 'no-engine' || nextStatus === 'error') {
          setStatus({
            status: nextStatus,
            ...(typeof data.message === 'string' && { message: data.message }),
            ...(typeof data.bytesReceived === 'number' && { bytesReceived: data.bytesReceived }),
          });
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      controller.abort();
      window.removeEventListener('message', onMessage);
    };
  }, [drive, file.ext, file.name, file.path]);

  return (
    <div className="preview">
      <p className="hint">
        {file.ext === 'swf'
          ? 'Play for a minute before installing. Some Flash games built with ActionScript 3 have glitches or stay blank, and this is the place to find out.'
          : 'Play for a minute before installing, to check that it starts and which controls it needs.'}
      </p>
      <ErrorText>{error}</ErrorText>
      {!error && status.status !== 'loading' && (
        <p className="hint" role="status">
          Isolated sandbox preview ({formatBytes(status.bytesReceived ?? 0)} transferred)
          {status.message ? ` — ${status.message}.` : '.'}
        </p>
      )}
      {!error && (
        /* Opaque origin (`allow-scripts` only): untrusted BYO files get zero access to kid.net DOM, storage, or caregiver cookies. */
        <iframe
          ref={frameRef}
          title={`Preview of ${file.name}`}
          src={shellUrl}
          sandbox="allow-scripts"
          allow="autoplay; fullscreen"
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  );
}
