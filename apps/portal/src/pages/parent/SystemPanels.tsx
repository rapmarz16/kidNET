import { useRef, useState } from 'react';
import { adminApi, isMissing, orWhenMissing } from '../../api.js';
import { StorageMeter } from '../../components/StorageMeter.js';
import { ErrorText, Field, SubmissionError } from '../../components/ui.js';
import { useLoadable, useRefreshWhileInUse, useSubmission } from '../../hooks.js';
import { downloadBlob } from '../../lib/download.js';
import {
  MAX_BACKUP_BYTES,
  RESTORED_LABELS,
  backupContents,
  formatBytes,
  readBackup,
  type BackupFile,
  type BackupRestored,
  type SystemHealth,
} from '../../lib/phase6.js';
import { formatDateTime } from '../../lib/time.js';

const POLL_MS = 10_000;

const loadHardware = async (signal?: AbortSignal): Promise<{ hardware: SystemHealth | null }> => ({
  hardware: await orWhenMissing(adminApi.systemHealth(signal), null),
});

export function HardwarePanel() {
  const { data, error, refresh } = useLoadable(loadHardware);
  const hardware = data?.hardware;
  useRefreshWhileInUse(refresh, POLL_MS, hardware !== null);
  return (
    <section className="panel" aria-label="Hardware and storage">
      <div className="section-head">
        <h3>Hardware &amp; Storage</h3>
        {hardware && (
          <button type="button" onClick={() => void refresh()}>
            Refresh readings
          </button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {hardware === null && <p className="hint">These readings need a newer KidNet server.</p>}
      {hardware && <Readings hardware={hardware} />}
    </section>
  );
}

function Readings({ hardware }: { hardware: SystemHealth }) {
  const { storage, memory, cpuTempC, wear, loadAvg } = hardware;
  const checks: Array<[label: string, state: boolean | null]> = [
    [`Write-ahead log (${wear.journalMode})`, wear.walMode],
    [`Screen time saved in batches, every ${wear.heartbeatFlushSeconds} s`, wear.heartbeatFlushSeconds >= 30],
    ['Temporary files kept in memory (/run/kidnet)', wear.tmpfsRunKidnet],
    ['Web server access log off', wear.nginxAccessLogOff],
    ['Fridge dragging saved sparingly', wear.fridgeDragThrottled],
  ];
  return (
    <>
      <StorageMeter
        label="Content storage"
        freeBytes={storage.packsFreeBytes}
        totalBytes={storage.packsTotalBytes}
      />
      <StorageMeter label="Memory" freeBytes={memory.freeBytes} totalBytes={memory.totalBytes} />
      <dl>
        <dt>Database</dt>
        <dd>
          {formatBytes(storage.dbBytes)} (plus {formatBytes(storage.walBytes)} write-ahead log)
        </dd>
        <dt>Creations</dt>
        <dd>{formatBytes(storage.creationsBytes)}</dd>
        <dt>KidNet’s memory use</dt>
        <dd>{formatBytes(memory.rssBytes)}</dd>
        <dt>CPU temperature</dt>
        <dd>
          {cpuTempC === null ? 'Not available' : `${Math.round(cpuTempC)} °C`}
          {/* A Raspberry Pi slows itself down from 80 °C. */}
          {cpuTempC !== null && cpuTempC >= 80 && <span className="error"> — too hot, check its airflow</span>}
        </dd>
        <dt>CPU load</dt>
        <dd>{loadAvg.map((load) => load.toFixed(2)).join(' · ')}</dd>
        <dt>System</dt>
        <dd>
          {hardware.platform} {hardware.arch}, Node {hardware.nodeVersion}
        </dd>
      </dl>
      <h4>Memory card care</h4>
      <ul className="wear">
        {checks.map(([label, state]) => (
          <li key={label}>
            <span className={`badge ${state === null ? '' : state ? 'badge-ok' : 'badge-warn'}`}>
              {state === null ? 'Unknown' : state ? 'OK' : 'Check'}
            </span>
            {label}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Says so plainly when this KidNet's server is older than its dashboard. */
async function whenSupported<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (isMissing(error)) throw new Error('Backups need a newer KidNet server.', { cause: error });
    throw error;
  }
}

interface BackupPanelProps {
  timezone: string;
  onRestored: () => void;
}

export function BackupPanel({ timezone, onRestored }: BackupPanelProps) {
  const [chosen, setChosen] = useState<BackupFile | null>(null);
  const [restored, setRestored] = useState<BackupRestored['restored'] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const download = useSubmission();
  const restore = useSubmission();

  const clear = () => {
    setChosen(null);
    if (inputRef.current) inputRef.current.value = '';
  };
  const choose = async (file: File | undefined) => {
    setChosen(null);
    setRestored(null);
    restore.setError(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) return restore.setError('This file is too big to be a KidNet backup.');
    const text = await file.text().catch(() => null);
    // Another file may have been picked while this one was being read.
    if (inputRef.current?.files?.[0] !== file) return;
    if (text === null) return restore.setError('This file could not be read.');
    const check = readBackup(text);
    if (check.ok) setChosen(check.backup);
    else restore.setError(check.problem);
  };
  const confirm = async (backup: BackupFile) => {
    const done = await restore.run(async () => {
      setRestored((await whenSupported(adminApi.restoreBackup(backup))).restored);
    });
    if (!done) return;
    clear();
    onRestored();
  };

  return (
    <section className="panel" aria-label="Backup and restore">
      <h3>Backup &amp; Restore</h3>
      <p>
        A backup holds your settings, children, devices and family pages. It does not hold content packs or
        creations.
      </p>
      <p className="hint">
        Privacy note: backups contain hashes of children’s 4-digit PINs (never caregiver passcodes or secret keys) and
        should be kept private.
      </p>
      <button
        type="button"
        className="primary"
        disabled={download.busy}
        onClick={() =>
          void download.run(async () => {
            const { blob, fileName } = await whenSupported(adminApi.backup());
            downloadBlob(blob, fileName);
          })
        }
      >
        Download Backup
      </button>
      <SubmissionError form={download} />
      <Field label="Restore from Backup" hint="Choose a kidnet-backup .json file. Nothing changes until you confirm.">
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          disabled={restore.busy}
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </Field>
      <SubmissionError form={restore} />
      {chosen && (
        <div className="confirm" role="group" aria-label="Confirm restore">
          <p>
            <strong>Restore the backup from {formatDateTime(chosen.exportedAt, timezone)}?</strong> What it holds can
            replace what is on this KidNet now. Consider downloading a fresh backup first.
          </p>
          <Counts rows={backupContents(chosen).map(({ label, count }) => [label, count])} />
          <div className="row">
            <button type="button" className="danger" disabled={restore.busy} onClick={() => void confirm(chosen)}>
              {restore.busy ? 'Restoring…' : 'Yes, restore this backup'}
            </button>
            <button type="button" disabled={restore.busy} onClick={clear}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {restored && (
        <div role="status">
          <p className="success">
            The backup was restored. Children have been signed out; newer children, devices and creations were kept.
          </p>
          <Counts rows={RESTORED_LABELS.map(([key, label]) => [label, restored[key]])} />
        </div>
      )}
    </section>
  );
}

function Counts({ rows }: { rows: Array<[label: string, count: number]> }) {
  return (
    <dl>
      {rows.map(([label, count]) => (
        <div key={label} className="count-row">
          <dt>{label}</dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  );
}
