import type { CapportStatus } from '@kidnet/shared';
import { useState } from 'react';
import { api, messageOf } from '../api.js';
import type { Loadable } from '../hooks.js';
import { navigate } from '../navigation.js';

interface WelcomeProps {
  capport: Loadable<CapportStatus>;
  onAck?: () => void;
}

export function Welcome({ capport, onAck }: WelcomeProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enter = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.ackCapport();
      capport.refresh();
      onAck?.();
      // Stay on this origin: the server's redirect names kid.net, which only resolves on KidNet Wi-Fi.
      navigate('/');
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };

  const problem = error ?? capport.error;

  return (
    <div className="welcome">
      <img src="/icon.svg" width="72" height="72" alt="" />
      <h1>Welcome to KidNet</h1>
      <p className="lead">A cozy little internet that lives right here at home.</p>
      <button type="button" className="primary" onClick={enter} disabled={busy}>
        Enter KidNet
      </button>
      {problem && <p role="alert">{problem}</p>}

      <section className="card" aria-labelledby="capport-title">
        <h2 id="capport-title">Network status</h2>
        <p>
          {capport.data === null
            ? 'Checking this device…'
            : capport.data.captive
              ? 'This device has not entered KidNet yet.'
              : 'This device is connected to KidNet.'}
        </p>
        {capport.data && <pre tabIndex={0}>{JSON.stringify(capport.data, null, 2)}</pre>}
        <button type="button" onClick={capport.refresh}>
          Check again
        </button>
      </section>
    </div>
  );
}
