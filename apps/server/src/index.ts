import { buildApp } from './app.js';
import { loadConfig } from './config/index.js';
import { installShutdownHandlers } from './shutdown.js';

const config = loadConfig();
const app = await buildApp(config, { logger: { level: config.devSim ? 'warn' : 'info' } });
installShutdownHandlers(app);

try {
  const address = await app.listen({ host: config.host, port: config.port });
  console.log(`kidnet-server listening on ${address}`);
  if (config.devSim) {
    console.log('Dev network simulator is ON (KIDNET_DEV_SIM=1). Never enable this on a real appliance.');
  }
} catch (error) {
  console.error(error);
  await app.close();
  process.exitCode = 1;
}
