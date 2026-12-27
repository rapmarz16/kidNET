import { useState } from 'react';
import { SimPanel } from './components/SimPanel.js';
import { useCapport, useHealth, useSession } from './hooks.js';
import { usePathname } from './navigation.js';
import { Home } from './pages/Home.js';
import { Welcome } from './pages/Welcome.js';

export function App() {
  const pathname = usePathname();
  const health = useHealth();
  const capport = useCapport();
  const session = useSession();
  const [simRefreshKey, setSimRefreshKey] = useState(0);

  const refreshAll = () => {
    health.refresh();
    capport.refresh();
  };

  return (
    <>
      <main className="page">
        {pathname === '/welcome' ? (
          <Welcome capport={capport} onAck={() => setSimRefreshKey((key) => key + 1)} />
        ) : (
          <Home health={health} session={session} />
        )}
      </main>
      {health.data?.devSimEnabled && (
        <SimPanel
          liveClock={session.clock}
          session={session}
          refreshKey={simRefreshKey}
          onChange={refreshAll}
        />
      )}
    </>
  );
}
