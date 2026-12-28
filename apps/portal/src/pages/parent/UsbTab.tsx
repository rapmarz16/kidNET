import { useCallback, useState } from 'react';
import { adminApi, orWhenMissing } from '../../api.js';
import { StorageMeter } from '../../components/StorageMeter.js';
import { UsbBrowser } from '../../components/UsbBrowser.js';
import { ErrorText, Field, SubmissionError } from '../../components/ui.js';
import { useLoadable, useSubmission } from '../../hooks.js';
import {
  CONTENT_KIND_LABELS,
  formatBytes,
  mayHoldGames,
  parentFolder,
  type UsbDrive,
  type UsbDrives,
} from '../../lib/phase6.js';
import { linkTo } from '../../navigation.js';
import { MaintenancePanel, type Maintenance } from './Maintenance.js';
import { UsbImport } from './UsbImport.js';

const loadDrives = async (signal?: AbortSignal): Promise<{ usb: UsbDrives | null }> => ({
  usb: await orWhenMissing(adminApi.usbDrives(signal), null),
});

interface UsbTabProps {
  devSimEnabled: boolean;
  maintenance: Maintenance;
}

export function UsbTab({ devSimEnabled, maintenance }: UsbTabProps) {
  const { data, error, refresh } = useLoadable(loadDrives);
  return (
    <>
      <h2>USB &amp; Maintenance</h2>
      <ErrorText>{error}</ErrorText>
      {data?.usb && <Drives usb={data.usb} refresh={refresh} />}
      {data && !data.usb && (
        <section className="panel">
          <h3>USB drive</h3>
          {devSimEnabled ? (
            <>
              <p className="hint">This is the simulator’s mock drive. Nothing here can be installed yet.</p>
              <UsbBrowser />
            </>
          ) : (
            <p>Adding content packs and your own games from a USB drive needs a newer KidNet server.</p>
          )}
        </section>
      )}
      <MaintenancePanel maintenance={maintenance} />
    </>
  );
}

function Drives({ usb, refresh }: { usb: UsbDrives; refresh: () => Promise<void> }) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const form = useSubmission();

  const ready = usb.drives.filter((drive) => !drive.ejected);
  const ejectedDrives = usb.drives.filter((drive) => drive.ejected);
  const drive = ready.find(({ id }) => id === chosenId) ?? ready[0];

  const eject = async ({ id, label }: UsbDrive) => {
    setNotice(null);
    const done = await form.run(async () => {
      const { ejected } = await adminApi.usbEject(id);
      if (!ejected) throw new Error(`KidNet could not eject ${label}. Wait a moment, then try again.`);
    });
    if (done) setNotice(`${label} is safe to unplug.`);
    await refresh();
  };

  return (
    <>
      <section className="panel" aria-label="USB drive">
        <div className="section-head">
          <h3>USB drive</h3>
          <button type="button" disabled={form.busy} onClick={() => void refresh()}>
            Refresh drives
          </button>
        </div>
        <StorageMeter
          label="KidNet storage"
          freeBytes={usb.storage.packsFreeBytes}
          totalBytes={usb.storage.packsTotalBytes}
        />
        {notice && (
          <p className="success" role="status">
            {notice}
          </p>
        )}
        {drive ? (
          <>
            <div className="row drive-row">
              <Field label="Drive">
                <select
                  value={drive.id}
                  disabled={form.busy}
                  onChange={(event) => {
                    setChosenId(event.target.value);
                    setNotice(null);
                  }}
                >
                  {ready.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="button" disabled={form.busy} onClick={() => void eject(drive)}>
                Safely Eject
              </button>
            </div>
            {drive.simulated && <p className="hint">This is the simulator’s mock drive.</p>}
          </>
        ) : ejectedDrives.length > 0 ? (
          <p>
            {ejectedDrives.map((item) => item.label).join(', ')} {ejectedDrives.length === 1 ? 'was' : 'were'} ejected.
            Unplug and plug it back in, then tap Refresh drives.
          </p>
        ) : (
          <p>Plug a USB drive into KidNet, wait a few seconds, then tap Refresh drives.</p>
        )}
        <SubmissionError form={form} />
      </section>
      {drive && <DriveFiles key={drive.id} drive={drive.id} onInstalled={refresh} />}
    </>
  );
}

function DriveFiles({ drive, onInstalled }: { drive: string; onInstalled: () => Promise<void> }) {
  const [path, setPath] = useState('');
  const [inspecting, setInspecting] = useState<string | null>(null);
  const [installed, setInstalled] = useState<string | null>(null);
  const load = useCallback((signal?: AbortSignal) => adminApi.usbBrowse({ drive, path }, signal), [drive, path]);
  const { data: folder, error, refresh } = useLoadable(load);

  const open = (next: string) => {
    setPath(next);
    setInspecting(null);
    setInstalled(null);
  };
  const inspect = (target: string) => {
    setInspecting(target);
    setInstalled(null);
  };

  return (
    <>
      <section className="panel" aria-label="Files on the drive">
        <div className="section-head">
          <h3>Files on the drive</h3>
          {path !== '' && (
            <button type="button" onClick={() => open(parentFolder(path))}>
              Up
            </button>
          )}
          <button type="button" onClick={() => void refresh()}>
            Refresh
          </button>
        </div>
        <p className="mono">/{path}</p>
        <ErrorText>{error}</ErrorText>
        {/* While the next folder loads, the previous one must not be clickable. */}
        {folder?.path === path && (
          <>
            {folder.entries.length === 0 && <p>This folder is empty.</p>}
            <ul className="usb-files">
              {folder.entries.map((entry) => (
                <li key={entry.path}>
                  {entry.type === 'directory' ? (
                    <button type="button" className="usb-folder" onClick={() => open(entry.path)}>
                      {entry.name}/
                    </button>
                  ) : (
                    <>
                      <div>
                        <span className="mono">{entry.name}</span>
                        <p className="hint">
                          {entry.contentKind ? CONTENT_KIND_LABELS[entry.contentKind] : 'Not importable'} ·{' '}
                          {formatBytes(entry.sizeBytes)}
                        </p>
                      </div>
                      {entry.contentKind && (
                        <button
                          type="button"
                          aria-label={`Inspect ${entry.name}`}
                          aria-pressed={inspecting === entry.path}
                          onClick={() => inspect(entry.path)}
                        >
                          Inspect
                        </button>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
            {mayHoldGames(folder.entries) && (
              <button type="button" onClick={() => inspect(path)}>
                Find games in this folder
              </button>
            )}
          </>
        )}
        {installed && (
          <p className="success" role="status">
            {installed} <a {...linkTo('/parent/content')}>Open the Content Library</a>
          </p>
        )}
      </section>
      {inspecting !== null && (
        <UsbImport
          key={inspecting}
          target={{ drive, path: inspecting }}
          onClose={() => setInspecting(null)}
          onInstalled={(message) => {
            setInspecting(null);
            setInstalled(message);
            void onInstalled();
          }}
        />
      )}
    </>
  );
}
