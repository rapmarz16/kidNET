import { UsbBrowser } from '../../components/UsbBrowser.js';

export function UsbTab({ devSimEnabled }: { devSimEnabled: boolean }) {
  return (
    <>
      <h2>USB &amp; Maintenance</h2>
      <section className="panel">
        <h3>USB drive</h3>
        {devSimEnabled ? (
          <>
            <p className="hint">This is the simulator’s mock drive. Nothing here can be installed yet.</p>
            <UsbBrowser />
          </>
        ) : (
          <p>Adding content packs and your own games from a USB drive is coming in a later update.</p>
        )}
      </section>
      <section className="panel">
        <h3>Ethernet maintenance</h3>
        <p>
          KidNet stays offline. A later update adds a short, timed window for updates over a network cable, which
          closes by itself.
        </p>
      </section>
    </>
  );
}
