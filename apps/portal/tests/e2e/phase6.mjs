// End-to-end verification of Phase 6 against the REAL Phase 6A backend across 3 viewports.
//   npm run build && npm run e2e:phase6 -w @kidnet/portal [-- <screenshot directory>]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { startAppliance } from './appliance.mjs';
import { Browser } from './browser.mjs';

const VIEWPORTS = [[390, 844], [768, 1024], [1280, 800]];
const PASSCODE = 'cozy-owl-7';
const shots = process.argv[2] ? resolve(process.argv[2]) : null;

/** Builds a minimal POSIX ustar .tar.gz archive for testing hostile .kidpack rejection (QA-09). */
function buildTarGz(entries) {
  const blocks = [];
  for (const [path, value] of Object.entries(entries)) {
    const content = Buffer.from(value);
    const header = Buffer.alloc(512);
    header.write(path, 0);
    header.write('0000644\0', 100);
    header.write(`${content.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('        0ustar\x0000', 148);
    const sum = header.reduce((total, byte) => total + byte, 0);
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(header, content, Buffer.alloc((512 - (content.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

function tamperedKidpack() {
  const manifest = JSON.stringify({
    schemaVersion: 1,
    pack: { slug: 'tampered-pack', title: 'Tampered Pack', version: '1.0.0', license: 'MIT', attribution: 'Test' },
    items: [
      {
        slug: 'tampered-item',
        title: 'Tampered Item',
        summary: 'Should never install.',
        wing: 'explore',
        type: 'minisite',
        executionModel: 'client_static',
        inputModes: ['touch', 'mouse'],
        minAge: 4,
        maxAge: 18,
        ageTiers: [1, 2, 3, 4],
        accessLevelDefault: 'guided',
        entryPath: 'app/index.html',
        offlineVerified: true,
        licenseSpdx: 'MIT',
        license: 'MIT',
        attribution: 'Test',
      },
    ],
  });
  const goodHtml = '<p>Original</p>';
  const badHtml = '<p>Tampered</p>';
  const checksums =
    `${createHash('sha256').update(manifest).digest('hex')}  manifest.json\n` +
    `${createHash('sha256').update(goodHtml).digest('hex')}  app/index.html\n`;
  return buildTarGz({ 'manifest.json': manifest, 'app/index.html': badHtml, 'checksums.sha256': checksums });
}

async function runFlow(browser, [width, height], dataDir) {
  const name = `${width}x${height}`;
  const step = (text) => console.log(`[${name}] ${text}`);
  const app = await startAppliance(dataDir);
  const expected = new Set();

  // Add hostile fixtures alongside the real mock-usb samples created by ensureMockUsbDir.
  const usbDir = join(dataDir, 'usb');
  await writeFile(join(usbDir, 'tampered.kidpack'), tamperedKidpack());
  await writeFile(join(usbDir, 'games', 'fake-exec.swf'), Buffer.from('MZ\x90\x00not-a-swf', 'latin1'));

  const page = await browser.device({
    label: name,
    origin: app.origin,
    width,
    height,
    mac: '3c:22:fb:30:00:01',
    timezone: 'Etc/UTC',
    isExpectedFailure: (status, path) =>
      (path === '/api/session/me' && (status === 401 || status === 403)) || expected.has(`${status} ${path}`),
  });
  const kid = await browser.device({
    label: `${name} kid`,
    origin: app.origin,
    width,
    height,
    mac: 'a4:77:33:30:00:02',
    timezone: 'Etc/UTC',
    isExpectedFailure: (status, path) => path === '/api/session/me' && (status === 401 || status === 403),
  });

  const look = async (title) => {
    if (shots) {
      await page.evaluate('scrollTo(0, 0)');
      const { cssContentSize } = await page.send('Page.getLayoutMetrics');
      const { data } = await page.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height: cssContentSize.height, scale: 1 },
      });
      await writeFile(join(shots, `phase6-${name}-${title}.png`), Buffer.from(data, 'base64'));
    }
    const overflow = await page.evaluate('document.documentElement.scrollWidth - innerWidth');
    assert.ok(overflow <= 0, `[${name}] "${title}" is ${overflow}px wider than the screen`);
    const small = await page.evaluate(`[...document.querySelectorAll('.page :is(button, select, input:not([type=checkbox]))')]
      .filter(e2e.visible).filter((el) => el.getBoundingClientRect().height < 47.9).map((el) => e2e.text(el))`);
    assert.deepEqual(small, [], `[${name}] "${title}" has touch targets under 48px`);
  };

  try {
    await page.goto('/welcome');
    await page.evaluate(`(async () => {
      const setup = await fetch('/api/setup/complete', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          passcode: ${JSON.stringify(PASSCODE)},
          caregiverName: 'Sam',
          ssid: 'KidNet',
          timezone: 'Etc/UTC',
        }),
      });
      if (!setup.ok) throw new Error('setup ' + setup.status);
      const profile = await fetch('/api/admin/profiles', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Ada', avatarKey: 'owl', ageTier: 2, pin: '1234' }),
      });
      if (!profile.ok) throw new Error('profile ' + profile.status);
    })()`);

    step('real USB discovery, hostile .kidpack rejection (QA-09), and valid .kidpack install');
    await page.goto('/parent/usb');
    await page.see('Mock USB drive');
    await page.see('This is the simulator’s mock drive.');
    await page.click('Inspect tampered.kidpack');
    await page.see('Tampered Pack');
    await page.see('does not match its SHA-256 checksum');
    const installDisabled = `[...document.querySelectorAll('button')].find((el) => el.innerText === 'Verify & Install').disabled`;
    assert.equal(await page.evaluate(installDisabled), true, 'tampered .kidpack must not be installable');
    await look('kidpack-tampered');

    await page.click('Inspect starter-pack-1.0.0.kidpack');
    await page.see('Sample USB Pack');
    await page.see('All checks passed.');
    assert.equal(await page.evaluate(installDisabled), false, 'valid .kidpack should be installable');
    await look('kidpack-valid');
    await page.click('Verify & Install');
    await page.see('Installed Sample USB Pack with 1 activity.');

    // Verify installed pack appears in Content Library and Kid Catalog.
    await page.click('Open the Content Library');
    await page.at('/parent/content');
    await page.see('Hello from USB');
    await kid.goto('/welcome');
    await kid.click('Enter KidNet');
    await kid.click('Ada');
    for (const digit of '1234') await kid.click(digit);
    await kid.see('Hi, Ada! Where to?');
    await kid.click('Explore');
    await kid.see('Hello from USB');

    step('real .zim inspect and install');
    await page.click('USB & Maintenance');
    await page.click('Inspect vikidia_en_sample.zim');
    await page.see('A valid ZIM archive');
    await page.fill('Title', 'Kids Encyclopedia');
    await page.check('Ages 7–9');
    await look('zim');
    await page.click('Install ZIM');
    await page.see('Installed Kids Encyclopedia.');
    assert.equal(existsSync(join(dataDir, 'zims', 'vikidia_en_sample.zim')), true, 'ZIM copied to zimsDir');

    step('real BYO folder inspect, opaque-origin Test Preview iframe, mixed-batch install & Safely Eject');
    await page.click('games/');
    await page.click('Find games in this folder');
    // 4 real sample games (classic.swf, maze.sb3, cart.tic, micro.wasm); hostile fake-exec.swf excluded from BYO panel!
    await page.see('4 selected');
    assert.equal(
      await page.evaluate(`document.querySelector('.usb-import')?.innerText.includes('fake-exec.swf') ?? false`),
      false,
      'hostile fake-exec.swf must be excluded from BYO import panel',
    );
    await page.click('Test Preview classic.swf');
    await page.see('ActionScript 3');
    // Verify opaque-origin sandbox isolation: NO allow-same-origin, contentDocument is null, and postMessage transfer succeeds.
    await page.see('Isolated sandbox preview');
    await page.see('The Flash player is not installed yet');
    const previewChecks = await page.evaluate(`(() => {
      const iframe = document.querySelector('.preview iframe');
      return {
        exists: Boolean(iframe),
        sandbox: iframe?.getAttribute('sandbox') ?? '',
        contentDocumentIsNull: iframe ? iframe.contentDocument === null : false,
      };
    })()`);
    assert.equal(previewChecks.exists, true, 'preview iframe must exist');
    assert.equal(previewChecks.sandbox, 'allow-scripts', 'preview iframe sandbox must be allow-scripts only');
    assert.equal(
      previewChecks.sandbox.includes('allow-same-origin'),
      false,
      'preview iframe sandbox must NOT include allow-same-origin',
    );
    assert.equal(
      previewChecks.contentDocumentIsNull,
      true,
      'opaque-origin preview iframe contentDocument must be null from parent',
    );
    await look('byo-preview');
    await page.click('Close preview of classic.swf');

    // Select a mixed batch (.swf + .wasm) with custom age tiers & input modes and install.
    await page.check('Select all 4');
    await page.see('Choose at least one game.');
    await page.check('classic.swf');
    await page.check('micro.wasm');
    await page.fill('Title', 'The Classic', 'classic.swf');
    await page.fill('Title', 'Micro Quest', 'micro.wasm');
    await page.check('Touch', 'How every selected game is played');
    await page.fill('Genre (optional)', 'arcade');
    await page.choose('Access level', 'Guided');
    await page.click('Install Selected Games');
    await page.see('Installed 2 games across 2 packs.');
    assert.equal(existsSync(join(dataDir, 'packs', 'byo-swf', 'manifest.json')), true);
    assert.equal(existsSync(join(dataDir, 'packs', 'byo-wasm', 'manifest.json')), true);

    await page.click('Up');
    await page.click('Safely Eject');
    await page.see('Mock USB drive is safe to unplug.');
    await page.see('Mock USB drive was ejected.');

    step('real Ethernet Maintenance Mode: open 15 min, banner across tabs, Close Now');
    await page.see('Kids’ Wi-Fi stays 100% air-gapped');
    await page.click('15 min');
    await page.click('Open Maintenance Window');
    await page.see('Ethernet maintenance is open.');
    const countdown = `document.querySelector('.maintenance-banner .countdown').textContent`;
    const before = await page.evaluate(countdown);
    assert.match(before, /^(15:00|14:5\d)$/);
    await page.waitFor(`${countdown} !== ${JSON.stringify(before)}`, 'the countdown to tick');
    await look('maintenance');
    for (const tab of ['Family Board', 'Profiles & Rules', 'Devices', 'Content Library', 'Creations', 'System Health']) {
      await page.click(tab);
      await page.see('Ethernet maintenance is open.');
    }
    await page.goto('/parent');
    await page.see('Ethernet maintenance is open.');
    await page.click('Close Now');
    await page.gone('Ethernet maintenance is open.');

    step('real Hardware & Storage telemetry, Backup download, tampered rejection, Restore & Audit Log');
    await page.click('System Health');
    await page.see('Hardware & Storage');
    await page.see('OK Write-ahead log (wal)');
    await page.see('OK Screen time saved in batches, every 30 s');
    await page.see('OK Fridge dragging saved sparingly');
    await page.see('hashes of children’s 4-digit PINs');

    const downloads = join(dataDir, 'downloads');
    await mkdir(downloads);
    await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await page.click('Download Backup');
    let saved = null;
    for (let i = 0; i < 200; i++) {
      const files = (await readdir(downloads)).filter((file) => /^kidnet-backup-\d{4}-\d{2}-\d{2}\.json$/.test(file));
      if (files.length > 0) {
        saved = join(downloads, files[0]);
        break;
      }
      await sleep(50);
    }
    assert.ok(saved, 'real backup file was not downloaded');
    const backupText = await readFile(saved, 'utf8');
    const parsedBackup = JSON.parse(backupText);
    assert.equal(parsedBackup.schemaVersion, 1);
    assert.equal(parsedBackup.data.profiles.length, 1);

    const pick = async (filePath) => {
      const { result } = await page.send('Runtime.evaluate', { expression: `document.querySelector('input[type=file]')` });
      await page.send('DOM.setFileInputFiles', { files: [filePath], objectId: result.objectId });
    };

    // Tampered backup is rejected by the real backend's SHA-256 verification.
    const tampered = structuredClone(parsedBackup);
    tampered.data.profiles[0].name = 'Mallory';
    const tamperedPath = join(downloads, 'tampered-backup.json');
    await writeFile(tamperedPath, JSON.stringify(tampered));
    expected.add('400 /api/admin/backup/restore');
    await pick(tamperedPath);
    await page.see('Restore the backup from');
    await page.click('Yes, restore this backup');
    await page.see('This backup file is damaged or was changed');

    // Real untampered backup restores cleanly and preserves caregiver session.
    await pick(saved);
    await page.see('Restore the backup from');
    await look('system-backup');
    await page.click('Yes, restore this backup');
    await page.see('The backup was restored.');

    // Audit Log reflects all real Phase 6 actions while caregiver remains signed in.
    await page.click('Refresh', 'Audit log');
    for (const label of [
      'Installed a content pack from USB',
      'Installed an encyclopedia from USB',
      'Installed your own games from USB',
      'Ejected a USB drive',
      'Opened an Ethernet maintenance window',
      'Closed the Ethernet maintenance window',
      'Downloaded a backup',
      'Restored a backup',
    ]) {
      await page.see(label);
    }

    assert.deepEqual(page.problems, [], `${name} parent: console errors or external requests`);
    assert.deepEqual(kid.problems, [], `${name} kid: console errors or external requests`);
    step(`passed: ${page.requestCount + kid.requestCount} requests against real Phase 6A backend, 0 external, 0 unexpected console errors`);
  } catch (error) {
    for (const p of [page, kid]) {
      if (p.problems.length > 0) console.error(p.label, p.problems);
    }
    throw error;
  } finally {
    await app.stop();
  }
}

const root = await mkdtemp(join(tmpdir(), 'kidnet-e2e-phase6-'));
if (shots) await mkdir(shots, { recursive: true });
let browser;
try {
  browser = await Browser.launch(join(root, 'browser'));
  console.log(`Using ${browser.name}`);
  const started = Date.now();
  const results = await Promise.allSettled(
    VIEWPORTS.map(async (viewport) => {
      const dataDir = join(root, viewport.join('x'));
      await mkdir(dataDir);
      await runFlow(browser, viewport, dataDir);
    }),
  );
  const failures = results.filter((result) => result.status === 'rejected');
  for (const { reason } of failures) console.error(reason);
  console.log(`${results.length - failures.length}/${results.length} viewports passed in ${Math.round((Date.now() - started) / 1000)}s`);
  if (failures.length > 0) process.exitCode = 1;
} finally {
  await browser?.close();
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
