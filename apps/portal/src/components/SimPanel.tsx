import {
  CLOCK_MULTIPLIERS,
  SESSION_STATUSES,
  type ClockSnapshot,
  type SessionStatus,
  type SimState,
  type UsbListing,
} from '@kidnet/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { messageOf, simApi } from '../api.js';
import type { SessionReadout } from '../hooks.js';

const STEPS = [
  { label: '+1m', seconds: 60 },
  { label: '+15m', seconds: 15 * 60 },
  { label: '+1h', seconds: 60 * 60 },
] as const;

const QUOTA_PRESETS = [
  { label: '11m', seconds: 11 * 60 },
  { label: '5m 5s', seconds: 5 * 60 + 5 },
  { label: '1m 5s', seconds: 65 },
  { label: '10s', seconds: 10 },
] as const;

const STATUS_LABELS: Record<SessionStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  locked_quota: 'Locked (quota)',
  locked_schedule: 'Locked (bedtime)',
};

const MS_PER_MINUTE = 60_000;

function formatQuota(seconds: number | null): string {
  if (seconds === null) return 'unlimited';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
}

interface SimPanelProps {
  liveClock: ClockSnapshot | null;
  session: SessionReadout;
  /** Incremented by the host page when client actions (like Enter KidNet) change simulator state. */
  refreshKey: number;
  /** Called after any change, so the page can reload what the simulator affects. */
  onChange: () => void;
}

export function SimPanel({ liveClock, session, refreshKey, onChange }: SimPanelProps) {
  const [state, setState] = useState<SimState | null>(null);
  const [usb, setUsb] = useState<UsbListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const fail = (reason: unknown) => setError(messageOf(reason));

  const apply = async (action: Promise<SimState>): Promise<boolean> => {
    try {
      setState(await action);
      setError(null);
      onChange();
      return true;
    } catch (reason) {
      fail(reason);
      return false;
    }
  };

  const browse = (path: string) => {
    simApi.usb(path).then((listing) => {
      setUsb(listing);
      setError(null);
    }, fail);
  };

  // Reload on open and whenever the host page signals an external state change (e.g. Enter KidNet).
  useEffect(() => {
    if (!open) return;
    simApi.state().then(setState, fail);
    simApi.usb('').then(setUsb, fail);
  }, [open, refreshKey]);

  const submitOffset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minutes = Number(new FormData(event.currentTarget).get('minutes'));
    void apply(simApi.setClock({ offsetMs: Math.round(minutes * MS_PER_MINUTE) }));
  };

  const submitQuota = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const seconds = Number(new FormData(event.currentTarget).get('seconds'));
    void apply(simApi.setQuota({ remainingSeconds: Math.max(0, Math.round(seconds)) }));
  };

  const submitDevice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const label = String(data.get('label'));
    const hostname = label.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'device';
    if (await apply(simApi.addDevice({ mac: String(data.get('mac')), label, hostname }))) form.reset();
  };

  const clock = liveClock ?? state?.clock;
  const liveRemaining = session.remainingTotal ?? state?.quota.remainingSeconds ?? null;
  const liveStatus = session.status ?? state?.quota.status ?? 'active';
  const liveWindDown = session.windDown ?? state?.quota.windDown ?? null;

  return (
    <details className="sim" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Dev network simulator</summary>
      {error && <p role="alert">{error}</p>}
      {state && (
        <div className="sim-body">
          <fieldset>
            <legend>Device</legend>
            <label>
              Browse as
              <select
                value={state.activeMac}
                onChange={(event) => void apply(simApi.selectClient(event.target.value))}
              >
                {state.devices.map((device) => (
                  <option key={device.mac} value={device.mac}>
                    {device.label} ({device.ip}, {device.acked ? 'entered' : 'captive'})
                  </option>
                ))}
              </select>
            </label>
            <p className="mono">{state.activeMac}</p>
            <div className="row">
              <button type="button" onClick={() => void apply(simApi.resetCapport(state.activeMac))}>
                Make captive again
              </button>
              <button type="button" onClick={() => void apply(simApi.resetCapport())}>
                Reset all devices
              </button>
            </div>
            <form className="row" onSubmit={(event) => void submitDevice(event)}>
              <label>
                New device name
                <input name="label" required maxLength={60} />
              </label>
              <label>
                MAC address
                <input name="mac" required placeholder="02:00:00:00:00:05" />
              </label>
              <button type="submit">Add device</button>
            </form>
          </fieldset>

          <fieldset>
            <legend>Clock</legend>
            {clock && (
              <p className="mono">
                {new Date(clock.clockIso).toLocaleString()} ({Math.round(clock.offsetMs / 1000)}s from
                real time)
              </p>
            )}
            <div className="row" role="group" aria-label="Clock speed">
              {CLOCK_MULTIPLIERS.map((multiplier) => (
                <button
                  key={multiplier}
                  type="button"
                  aria-pressed={state.clock.multiplier === multiplier}
                  onClick={() => void apply(simApi.setClock({ multiplier }))}
                >
                  {multiplier}x
                </button>
              ))}
            </div>
            <div className="row" role="group" aria-label="Step forward">
              {STEPS.map((step) => (
                <button
                  key={step.label}
                  type="button"
                  onClick={() => void apply(simApi.advanceClock(step.seconds))}
                >
                  {step.label}
                </button>
              ))}
              <button type="button" onClick={() => void apply(simApi.resetClock())}>
                Reset clock
              </button>
            </div>
            <form className="row" onSubmit={submitOffset}>
              <label>
                Offset in minutes
                <input name="minutes" type="number" step="any" required defaultValue={0} />
              </label>
              <button type="submit">Set offset</button>
            </form>
          </fieldset>

          <fieldset>
            <legend>Quota &amp; wind-down</legend>
            <p className="mono">
              Remaining: {formatQuota(liveRemaining)} · Status: {liveStatus} · Wind-down:{' '}
              {liveWindDown ?? 'none'} · onSaveGrace: {session.saveGraceCount}x
            </p>
            <div className="row" role="group" aria-label="Quota presets">
              {QUOTA_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => void apply(simApi.setQuota({ remainingSeconds: preset.seconds }))}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void apply(simApi.setQuota({ remainingSeconds: null }))}
              >
                Unlimited
              </button>
              <button type="button" onClick={() => void apply(simApi.setQuota({ reset: true }))}>
                Reset quota
              </button>
            </div>
            <div className="row" role="group" aria-label="Session status">
              {SESSION_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={liveStatus === status}
                  onClick={() => void apply(simApi.setQuota({ status }))}
                >
                  {STATUS_LABELS[status]}
                </button>
              ))}
            </div>
            <div className="row">
              <button
                type="button"
                aria-pressed={state.quota.inCreateWing}
                onClick={() =>
                  void apply(simApi.setQuota({ inCreateWing: !state.quota.inCreateWing }))
                }
              >
                Create Wing grace (2m): {state.quota.inCreateWing ? 'On' : 'Off'}
              </button>
            </div>
            <form className="row" onSubmit={submitQuota}>
              <label>
                Remaining seconds
                <input name="seconds" type="number" min={0} max={86400} required defaultValue={660} />
              </label>
              <button type="submit">Set quota</button>
            </form>
          </fieldset>

          <fieldset>
            <legend>Mock USB drive</legend>
            {usb && (
              <>
                <div className="row">
                  <span className="mono usb-path">/{usb.path}</span>
                  {usb.path !== '' && (
                    <button
                      type="button"
                      onClick={() => browse(usb.path.split('/').slice(0, -1).join('/'))}
                    >
                      Up
                    </button>
                  )}
                  <button type="button" onClick={() => browse(usb.path)}>
                    Refresh
                  </button>
                </div>
                {usb.entries.length === 0 && <p>This folder is empty.</p>}
                <ul className="usb">
                  {usb.entries.map((entry) => (
                    <li key={entry.path}>
                      {entry.type === 'directory' ? (
                        <button type="button" onClick={() => browse(entry.path)}>
                          {entry.name}/
                        </button>
                      ) : (
                        <>
                          <span className="mono">{entry.name}</span>
                          <span>{entry.contentKind ?? 'not importable'}</span>
                          <span>{entry.sizeBytes} B</span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </fieldset>
        </div>
      )}
    </details>
  );
}
