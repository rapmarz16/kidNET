// Cross-platform dev runner: `node scripts/dev.mjs [server] [portal]`.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultPacksDir, stageBuiltinPacks } from './stage-builtin-packs.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

const targets = {
  server: {
    cwd: 'apps/server',
    args: ['--conditions=kidnet-source', '--import', 'tsx', '--watch', '--watch-preserve-output', 'src/index.ts'],
  },
  portal: {
    cwd: 'apps/portal',
    args: ['../../node_modules/vite/bin/vite.js'],
  },
};

const names = process.argv.slice(2);
if (names.length === 0 || names.some((name) => !Object.hasOwn(targets, name))) {
  console.error(`Usage: node scripts/dev.mjs [${Object.keys(targets).join('] [')}]`);
  process.exit(2);
}

// On by default for local development; set KIDNET_DEV_SIM=0 to run without the simulator.
const env = { KIDNET_DEV_SIM: '1', ...process.env };
if (names.includes('server')) {
  const packsDir = defaultPacksDir(env);
  const staged = stageBuiltinPacks(packsDir);
  if (staged.length > 0) console.log(`Staged built-in packs into ${packsDir}: ${staged.join(', ')}`);
}
const children = names.map((name) =>
  spawn(process.execPath, targets[name].args, {
    cwd: join(root, targets[name].cwd),
    env,
    stdio: 'inherit',
  }),
);

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    // Windows has no signals to forward, and killing only the parent would orphan watch workers.
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else child.kill('SIGTERM');
  }
}

for (const child of children) child.on('exit', (code) => stop(code ?? 1));
// Ctrl+C reaches the children through the console too; give them time to close cleanly.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => setTimeout(() => stop(0), 1500).unref());
}
