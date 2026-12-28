// The built server behind a stand-in for nginx: static portal files, the same CSP, and the same proxying.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { answerFromFakeCatalog } from './fake-catalog.mjs';

const serverEntry = fileURLToPath(new URL('../../../server/dist/index.js', import.meta.url));
const portalDist = fileURLToPath(new URL('../../dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// Stricter than nginx's `connect-src 'self' ws://kid.net`, which also covers the live connection.
const CSP =
  "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'";

const listen = (server) =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

export async function startAppliance(dataDir, { packsDir = join(dataDir, 'packs') } = {}) {
  for (const path of [serverEntry, join(portalDist, 'index.html')]) {
    if (!existsSync(path)) throw new Error(`${path} is missing. Run "npm run build" first.`);
  }
  const resetFile = join(dataDir, 'KIDNET_RESET_PIN');
  let child;
  let serverPort;
  const startServer = async () => {
    child = spawn(process.execPath, [serverEntry], {
      env: {
        ...process.env,
        KIDNET_DEV_SIM: '1',
        KIDNET_PORT: '0',
        KIDNET_DB_PATH: join(dataDir, 'kidnet.db'),
        KIDNET_PACKS_DIR: packsDir,
        KIDNET_CREATIONS_DIR: join(dataDir, 'creations'),
        KIDNET_MOCK_USB_DIR: join(dataDir, 'usb'),
        KIDNET_MOCK_LEASE_FILE: join(dataDir, 'leases'),
        KIDNET_RESET_PIN_FILE: resetFile,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    serverPort = await new Promise((resolve, reject) => {
      child.once('exit', (code) => reject(new Error(`kidnet-server exited with ${code}`)));
      child.stdout.on('data', (chunk) => {
        const port = /listening on http:\/\/[^:]+:(\d+)/.exec(String(chunk))?.[1];
        if (port) resolve(Number(port));
      });
    });
  };
  const stopServer = async () => {
    child.kill();
    while (child.exitCode === null && child.signalCode === null) await sleep(20);
  };
  await startServer();

  const appliance = {
    useFakeCatalog: false,
    /** Set to `async (req, res, url) => boolean` to answer some API routes instead of the server. */
    answerApi: null,
  };
  const upstream = (req) => ({ host: '127.0.0.1', port: serverPort, path: req.url, method: req.method, headers: req.headers });

  const edge = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const { pathname, searchParams } = url;
    const isApi = pathname.startsWith('/api/');
    const isProxied = isApi || /^\/(?:apps|kiwix)(?:\/|$)/.test(pathname);
    if (isApi && appliance.answerApi && (await appliance.answerApi(req, res, url))) return;
    if (isProxied) {
      const fake = isApi && appliance.useFakeCatalog && answerFromFakeCatalog(req.method, pathname, searchParams);
      if (fake) {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(fake));
        return;
      }
      req.pipe(
        request(upstream(req), (answer) => {
          res.writeHead(answer.statusCode, answer.headers);
          answer.pipe(res);
        }).on('error', () => res.destroy()),
      );
      return;
    }
    const file = join(portalDist, normalize(pathname));
    const path = extname(file) && existsSync(file) ? file : join(portalDist, 'index.html');
    res
      .writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'content-security-policy': CSP })
      .end(await readFile(path));
  });
  edge.on('upgrade', (req, socket, head) => {
    const proxied = request(upstream(req));
    proxied.on('upgrade', (answer, server, firstFrames) => {
      const headers = answer.rawHeaders.flatMap((name, i, all) => (i % 2 === 0 ? [`${name}: ${all[i + 1]}`] : []));
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers.join('\r\n')}\r\n\r\n`);
      server.on('error', () => socket.destroy()).on('close', () => socket.destroy());
      socket.on('error', () => server.destroy()).on('close', () => server.destroy());
      // The server's `welcome` can arrive together with its handshake.
      socket.write(firstFrames);
      server.write(head);
      server.pipe(socket).pipe(server);
    });
    proxied.on('error', () => socket.destroy());
    proxied.end();
  });
  const edgePort = await listen(edge);

  return Object.assign(appliance, {
    origin: `http://127.0.0.1:${edgePort}`,
    async sim(path, body) {
      const response = await fetch(`http://127.0.0.1:${serverPort}/api/dev/sim/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`sim ${path}: ${await response.text()}`);
      return response.json();
    },
    async stop() {
      edge.closeAllConnections();
      edge.close();
      await stopServer();
    },
    /** Restarts with the reset file on the boot drive, like a parent who forgot the passcode. */
    async resetPasscode() {
      await stopServer();
      await writeFile(resetFile, '');
      await startServer();
    },
  });
}
