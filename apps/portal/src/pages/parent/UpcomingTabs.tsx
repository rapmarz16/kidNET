import { UsbBrowser } from '../../components/UsbBrowser.js';

/** The studios that fill this gallery arrive with the Create Wing. */
export function CreationsTab() {
  return (
    <>
      <h2>Creations Gallery</h2>
      <section className="empty">
        <p className="lead">No creations yet.</p>
        <p>
          Drawings, flipbooks, comics, beats and stories will show up here once the Create Wing studios are
          installed. You will be able to print them or save them to this device.
        </p>
      </section>
    </>
  );
}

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
