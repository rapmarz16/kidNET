import type { Bootstrap } from '@kidnet/shared';
import { useEffect, useRef } from 'react';
import { api } from '../../api.js';
import { PasscodeForm, ResetPasscode } from '../../components/PasscodeForms.js';
import { SyncClockButton, type ClockSyncProps } from '../../components/SyncClockButton.js';
import { SubmissionError } from '../../components/ui.js';
import { useSubmission, type Auth, type HealthReading, type LiveSession, type Loadable } from '../../hooks.js';
import { PARENT_TABS, parentPath, type ParentTab } from '../../lib/parent-tabs.js';
import { describeDrift } from '../../lib/time.js';
import { linkTo } from '../../navigation.js';
import { BoardTab } from './BoardTab.js';
import { ContentTab } from './ContentTab.js';
import { CreationsTab } from './CreationsTab.js';
import { DevicesTab } from './DevicesTab.js';
import { MaintenanceBanner, useMaintenance } from './Maintenance.js';
import { ProfilesTab } from './ProfilesTab.js';
import { SystemTab } from './SystemTab.js';
import { UsbTab } from './UsbTab.js';

interface ParentPageProps {
  tab: ParentTab;
  bootstrap: Bootstrap;
  refreshBootstrap: () => void;
  health: Loadable<HealthReading>;
  auth: Auth;
  session: LiveSession;
}

export function ParentPage(props: ParentPageProps) {
  const { auth, bootstrap, refreshBootstrap } = props;
  const signedIn = () => {
    auth.signedIn({ role: 'caregiver' });
    refreshBootstrap();
  };

  if (bootstrap.passcodeResetRequired) {
    return (
      <main className="page">
        <ResetPasscode onDone={signedIn} />
      </main>
    );
  }
  if (auth.identity.role !== 'caregiver') {
    return (
      <main className="page">
        <section className="panel narrow" aria-labelledby="parent-title">
          <h1 id="parent-title">Grown-Ups</h1>
          <PasscodeForm
            onResetRequired={refreshBootstrap}
            login={async (passcode) => {
              await api.parentLogin(passcode);
              signedIn();
            }}
          />
          <details>
            <summary>Forgot the passcode?</summary>
            <p>
              Turn KidNet off, put its memory card in a computer, and create an empty file named{' '}
              <span className="mono">KIDNET_RESET_PIN</span> on the boot drive. Start KidNet again and come back
              here to choose a new one. Nothing else is erased.
            </p>
          </details>
          <a {...linkTo('/')}>Back to KidNet</a>
        </section>
      </main>
    );
  }
  return <Dashboard {...props} />;
}

function Dashboard({ tab, bootstrap, refreshBootstrap, health, auth, session }: ParentPageProps) {
  const { timezone } = bootstrap;
  const lock = useSubmission();
  const maintenance = useMaintenance();
  const tabsRef = useRef<HTMLElement>(null);

  // On a phone the tabs scroll sideways, so bring the chosen one into view.
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [tab]);

  return (
    <div className="dashboard">
      <header className="dash-header">
        <h1>Parent Dashboard</h1>
        <a className="button" {...linkTo('/')}>
          Kids’ page
        </a>
        <button type="button" disabled={lock.busy} onClick={() => void lock.run(auth.signOut)}>
          Lock
        </button>
      </header>
      <nav className="dash-tabs" aria-label="Dashboard" ref={tabsRef}>
        {PARENT_TABS.map(({ id, label }) => (
          <a key={id} {...linkTo(parentPath(id))} aria-current={id === tab ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <main className="page">
        <SubmissionError form={lock} />
        <MaintenanceBanner maintenance={maintenance} />
        <DriftBanner health={health} timezone={timezone} onSynced={refreshBootstrap} />
        {tab === 'board' && <BoardTab session={session} timezone={timezone} />}
        {tab === 'profiles' && <ProfilesTab refreshBootstrap={refreshBootstrap} />}
        {tab === 'devices' && (
          <DevicesTab thisDeviceId={bootstrap.device?.id ?? null} timezone={timezone} refreshBootstrap={refreshBootstrap} />
        )}
        {tab === 'content' && <ContentTab />}
        {tab === 'creations' && <CreationsTab />}
        {tab === 'usb' && <UsbTab devSimEnabled={health.data?.devSimEnabled === true} maintenance={maintenance} />}
        {tab === 'system' && <SystemTab health={health} timezone={timezone} onSynced={refreshBootstrap} />}
      </main>
    </div>
  );
}

function DriftBanner(props: ClockSyncProps) {
  const drift = props.health.data && describeDrift(props.health.data.driftMs);
  if (!drift) return null;
  return (
    <section className="drift" role="status">
      <p>
        <strong>KidNet’s clock is {drift}.</strong> Bedtimes and daily limits will be off until it is set.
      </p>
      <SyncClockButton {...props} />
    </section>
  );
}
