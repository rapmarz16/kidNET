import type {
  ChildProfile,
  Device,
  DeviceBindingMode,
  DeviceList,
  UnknownDevicePolicy,
  UpdateDevice,
} from '@kidnet/shared';
import { useCallback, useState } from 'react';
import { adminApi } from '../../api.js';
import { Choice, ErrorText, Field } from '../../components/ui.js';
import { useLoadable, useSubmission } from '../../hooks.js';
import { formatDateTime } from '../../lib/time.js';

const APPROVAL_COPY = { approved: 'Allowed', pending: 'Waiting for approval', blocked: 'Blocked' } as const;
const POLICY_OPTIONS: ReadonlyArray<{ value: UnknownDevicePolicy; label: string }> = [
  { value: 'pin_only', label: 'PIN is enough' },
  { value: 'approval_required', label: 'Ask me first' },
];

interface DevicesTabProps {
  thisDeviceId: string | null;
  timezone: string;
  refreshBootstrap: () => void;
}

export function DevicesTab({ thisDeviceId, timezone, refreshBootstrap }: DevicesTabProps) {
  const load = useCallback(async (signal?: AbortSignal): Promise<DeviceList & { profiles: ChildProfile[] }> => {
    const [devices, { profiles }] = await Promise.all([adminApi.devices(signal), adminApi.profiles(signal)]);
    return { ...devices, profiles };
  }, []);
  const { data, error, refresh } = useLoadable(load);
  const policy = useSubmission();
  const reload = () => {
    refresh();
    refreshBootstrap();
  };

  const devices = [...(data?.devices ?? [])].sort(
    (a, b) =>
      Number(b.approvalStatus === 'pending') - Number(a.approvalStatus === 'pending') ||
      b.lastSeenAt.localeCompare(a.lastSeenAt),
  );
  return (
    <>
      <div className="section-head">
        <h2>Devices</h2>
        <button type="button" onClick={refresh}>
          Refresh
        </button>
      </div>
      <ErrorText>{error ?? policy.error}</ErrorText>
      {data && (
        <section className="panel">
          <h3>When a new device joins</h3>
          <Choice
            label="New device rule"
            value={data.unknownDevicePolicy}
            options={POLICY_OPTIONS}
            onChange={(value) =>
              void policy.run(() => adminApi.setDevicePolicy(value)).then((done) => done && reload())
            }
          />
          <p className="hint">
            {data.unknownDevicePolicy === 'pin_only'
              ? 'Any device on the Wi-Fi can open the sign-in page.'
              : 'New devices show a code and wait here until you allow them.'}
          </p>
        </section>
      )}
      {data && devices.length === 0 && <p className="lead">No devices have joined yet.</p>}
      <ul className="stack-list">
        {devices.map((device) => (
          <DeviceCard
            // Starts over from the saved values after each change.
            key={`${device.id}|${device.nickname}|${device.boundProfileId}|${device.bindingMode}`}
            device={device}
            profiles={data?.profiles ?? []}
            isThisDevice={device.id === thisDeviceId}
            timezone={timezone}
            onChanged={reload}
          />
        ))}
      </ul>
      <PrivateAddressHelp />
    </>
  );
}

interface DeviceCardProps {
  device: Device;
  profiles: ChildProfile[];
  isThisDevice: boolean;
  timezone: string;
  onChanged: () => void;
}

function DeviceCard({ device, profiles, isThisDevice, timezone, onChanged }: DeviceCardProps) {
  const [nickname, setNickname] = useState(device.nickname ?? '');
  const [childId, setChildId] = useState(device.boundProfileId ?? '');
  const [mode, setMode] = useState<Exclude<DeviceBindingMode, 'none'>>(
    device.bindingMode === 'none' ? 'auto_login' : device.bindingMode,
  );
  const { busy, error, run } = useSubmission();
  const title = device.nickname ?? device.hostnameHint ?? 'Unnamed device';
  const child = profiles.find((profile) => profile.id === childId);

  const update = (changes: Omit<UpdateDevice, 'id'>) =>
    void run(() => adminApi.updateDevice({ id: device.id, ...changes })).then((done) => done && onChanged());

  return (
    <li className="panel device" aria-label={title}>
      <div className="section-head">
        <div>
          <h3>
            {title} {isThisDevice && <small>(this device)</small>}
          </h3>
          <p className={`status status-${device.approvalStatus}`}>
            {APPROVAL_COPY[device.approvalStatus]}
            {device.approvalStatus === 'pending' && device.pairingCode && (
              <>
                {' '}
                · code <strong className="mono">{device.pairingCode}</strong>
              </>
            )}
          </p>
        </div>
        {device.approvalStatus !== 'approved' && (
          <button type="button" className="primary" disabled={busy} onClick={() => update({ approvalStatus: 'approved' })}>
            {device.approvalStatus === 'blocked' ? 'Unblock' : 'Approve'}
          </button>
        )}
        {device.approvalStatus !== 'blocked' && (
          <button type="button" disabled={busy} onClick={() => update({ approvalStatus: 'blocked' })}>
            Block
          </button>
        )}
      </div>
      <p className="hint mono">
        {device.macAddress}
        {device.lastIp && ` · ${device.lastIp}`}
        {device.hostnameHint && ` · ${device.hostnameHint}`}
      </p>
      <p className="hint">Last seen {formatDateTime(device.lastSeenAt, timezone)}</p>
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          update({
            nickname: nickname.trim() || null,
            ...(childId === '' ? { boundProfileId: null } : { boundProfileId: childId, bindingMode: mode }),
          });
        }}
      >
        <Field label="Nickname">
          <input maxLength={60} autoComplete="off" value={nickname} onChange={(event) => setNickname(event.target.value)} />
        </Field>
        <Field label="Belongs to">
          <select value={childId} onChange={(event) => setChildId(event.target.value)}>
            <option value="">Everyone (shared)</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </select>
        </Field>
        {childId !== '' && (
          <Field label="Sign-in">
            <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
              <option value="auto_login">Open without a PIN</option>
              <option value="pin_locked">Ask for {child ? `${child.name}’s` : 'their'} PIN</option>
            </select>
          </Field>
        )}
        <button type="submit" disabled={busy}>
          Save
        </button>
      </form>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

function PrivateAddressHelp() {
  return (
    <details className="panel">
      <summary>A device keeps showing up as new? Turn off Private Wi-Fi Address</summary>
      <p>
        Many devices hide behind a changing address, so KidNet stops recognizing them. Change this for the
        KidNet network only, on the child’s device:
      </p>
      <dl className="help-list">
        <dt>iPhone and iPad</dt>
        <dd>Settings → Wi-Fi → the ⓘ next to KidNet → Private Wi-Fi Address → Off or Fixed</dd>
        <dt>Android</dt>
        <dd>Settings → Wi-Fi → the gear next to KidNet → Privacy → Use device MAC</dd>
        <dt>Windows</dt>
        <dd>Settings → Network &amp; internet → Wi-Fi → KidNet properties → Random hardware addresses → Off</dd>
      </dl>
      <p>Then rejoin the Wi-Fi and link the device again here.</p>
    </details>
  );
}
