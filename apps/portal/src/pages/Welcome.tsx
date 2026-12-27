import type { CapportStatus } from '@kidnet/shared';
import { api } from '../api.js';
import { ErrorText } from '../components/ui.js';
import { WingArt } from '../components/Art.js';
import { useSubmission, type Loadable } from '../hooks.js';
import { navigate } from '../navigation.js';

interface WelcomeProps {
  capport: Loadable<CapportStatus>;
  setupCompleted: boolean;
  onAck: () => void;
}

export function Welcome({ capport, setupCompleted, onAck }: WelcomeProps) {
  const { busy, error, run } = useSubmission();

  const enter = async () => {
    if (!(await run(api.ackCapport))) return;
    capport.refresh();
    onAck();
    // Stay on this origin: the server's redirect names kid.net, which only resolves on KidNet Wi-Fi.
    navigate(setupCompleted ? '/' : '/setup');
  };

  return (
    <main className="page welcome">
      <WingArt wing="explore" className="welcome-art" />
      <h1>Welcome to KidNet</h1>
      <p className="lead">A cozy little internet that lives right here at home.</p>
      <button type="button" className="primary big" onClick={() => void enter()} disabled={busy}>
        Enter KidNet
      </button>
      <ErrorText>{error ?? capport.error}</ErrorText>

      <section className="panel" aria-labelledby="capport-title">
        <h2 id="capport-title">Network status</h2>
        <p>
          {capport.data === null
            ? 'Checking this device…'
            : capport.data.captive
              ? 'This device has not entered KidNet yet.'
              : 'This device is connected to KidNet.'}
        </p>
        <p className="hint">KidNet never uses the internet, so “no internet” messages are normal here.</p>
        {capport.data && <pre tabIndex={0}>{JSON.stringify(capport.data, null, 2)}</pre>}
        <button type="button" onClick={capport.refresh}>
          Check again
        </button>
      </section>
    </main>
  );
}
