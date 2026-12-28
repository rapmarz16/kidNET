// End-to-end check of the Phase 6 dashboard pages against a stand-in for their routes (fake-phase6.mjs).
//   npm run build && npm run e2e:phase6 -w @kidnet/portal [-- <screenshot directory>]
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAppliance } from './appliance.mjs';
import { Browser } from './browser.mjs';
import { createFakePhase6 } from './fake-phase6.mjs';

const VIEWPORTS = [[390, 844], [768, 1024], [1280, 800]];
const shots = process.argv[2] ? resolve(process.argv[2]) : null;

async function runFlow(browser, [width, height], dataDir) {
  const name = `${width}x${height}`;
  const step = (text) => console.log(`[${name}] ${text}`);
  const app = await startAppliance(dataDir);
  const fake = createFakePhase6();
  app.answerApi = fake.answerApi;
  const page = await browser.device({
    label: name,
    origin: app.origin,
    width,
    height,
    mac: '3c:22:fb:30:00:01',
    timezone: 'Etc/UTC',
    isExpectedFailure: (status, path) => path === '/api/session/me' && (status === 401 || status === 403),
    // Chromium always logs this advice for `sandbox="allow-scripts allow-same-origin"`.
    isExpectedLog: ({ level, text }) => level === 'warning' && text.includes('allow-scripts and allow-same-origin'),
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
    await page.evaluate(`fetch('/api/setup/complete', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passcode: 'cozy-owl-7', caregiverName: 'Sam', ssid: 'KidNet', timezone: 'Etc/UTC' }),
    }).then((response) => { if (!response.ok) throw new Error('setup ' + response.status); })`);

    step('.kidpack: inspect, re-inspect with the license choice, install');
    await page.goto('/parent/usb');
    await page.see('mock drive');
    await page.see('20.0 GB free of 58.0 GB');
    await page.click('Inspect nature.kidpack');
    await page.see('Nature Pack');
    await page.see('Error: This license allows personal use only.');
    const installDisabled = `[...document.querySelectorAll('button')].find((el) => el.innerText === 'Verify & Install').disabled`;
    assert.equal(await page.evaluate(installDisabled), true);
    await look('kidpack');
    await page.check('Allow licenses for personal, non-commercial use only');
    await page.see('Warning: This license allows personal use only.');
    await page.click('Verify & Install');
    await page.see('Installed Nature Pack with 1 activity.');
    assert.deepEqual(fake.last('usb/install/kidpack').body, {
      drive: 'usb-1', path: 'nature.kidpack', allowPersonalNonCommercial: true,
    });

    step('.zim: describe and install');
    await page.click('Inspect vikidia.zim');
    await page.see('A valid ZIM archive');
    await page.fill('Title', 'Kids Encyclopedia');
    await page.check('Ages 7–9');
    await look('zim');
    await page.click('Install ZIM');
    await page.see('Installed Kids Encyclopedia.');
    assert.deepEqual(fake.last('usb/install/zim').body, {
      drive: 'usb-1', path: 'vikidia.zim', title: 'Kids Encyclopedia',
      minAge: 10, maxAge: 18, ageTiers: [3, 4], accessLevelDefault: 'standard',
    });

    step('own games: preview, edit and install a selection');
    await page.click('games/');
    await page.click('Find games in this folder');
    await page.see('4 selected');
    await page.click('Test Preview classic.swf');
    await page.see('ActionScript 3');
    await page.waitFor(`document.querySelector('.preview iframe').contentDocument?.body?.innerText.includes('Player is running')`, 'the player');
    assert.deepEqual(fake.last('usb/preview-shell/swf').params, { drive: 'usb-1', path: 'games/classic.swf' });
    await look('byo');
    await page.click('Close preview of classic.swf');
    await page.check('Select all 4');
    await page.see('Choose at least one game.');
    await page.check('classic.swf');
    await page.fill('Title', 'The Classic', 'classic.swf');
    await page.check('Touch', 'How every selected game is played');
    await page.check('Keyboard', 'How classic.swf is played');
    await page.fill('Genre (optional)', 'arcade');
    await page.choose('Access level', 'Guided');
    await page.click('Install Selected Games');
    await page.see('Installed 1 game.');
    assert.deepEqual(fake.last('usb/install/byo').body, {
      drive: 'usb-1',
      items: [{
        path: 'games/classic.swf', title: 'The Classic', wing: 'play', genre: 'arcade', inputModes: ['touch', 'mouse'],
        minAge: 7, maxAge: 18, ageTiers: [2, 3, 4], accessLevelDefault: 'guided',
      }],
    });
    await page.click('Up');
    await page.click('Safely Eject');
    await page.see('FAMILY USB is safe to unplug.');

    step('maintenance window: open, seen on every tab, closed from the banner');
    await page.see('Kids’ Wi-Fi stays 100% air-gapped');
    await page.click('30 min');
    await page.click('Open Maintenance Window');
    await page.see('Ethernet maintenance is open.');
    assert.deepEqual(fake.last('maintenance/open').body, { minutes: 30 });
    const countdown = `document.querySelector('.maintenance-banner .countdown').textContent`;
    const before = await page.evaluate(countdown);
    assert.match(before, /^(30:00|29:5\d)$/);
    await page.waitFor(`${countdown} !== ${JSON.stringify(before)}`, 'the countdown to move');
    await look('maintenance');
    for (const tab of ['Family Board', 'Profiles & Rules', 'Devices', 'Content Library', 'Creations', 'System Health']) {
      await page.click(tab);
      await page.see('Ethernet maintenance is open.');
    }
    await page.goto('/parent');
    await page.see('Ethernet maintenance is open.');
    await page.click('Close Now');
    await page.gone('Ethernet maintenance is open.');
    assert.equal(fake.untilMs, 0);

    step('hardware readings, backup and restore');
    await page.click('System Health');
    await page.see('55 °C');
    await page.see('OK Write-ahead log (wal)');
    await page.see('Unknown Web server access log off');
    const downloads = join(dataDir, 'downloads');
    await mkdir(downloads);
    await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await page.click('Download Backup');
    const saved = join(downloads, 'kidnet-backup-2026-03-01.json');
    for (let i = 0; !existsSync(saved); i++) {
      assert.ok(i < 200, 'the backup was not saved');
      await sleep(50);
    }
    assert.equal(await readFile(saved, 'utf8'), fake.backupText);

    const pick = async (path) => {
      const { result } = await page.send('Runtime.evaluate', { expression: `document.querySelector('input[type=file]')` });
      await page.send('DOM.setFileInputFiles', { files: [path], objectId: result.objectId });
    };
    const wrong = join(downloads, 'wrong.json');
    await writeFile(wrong, '{"hello":1}');
    await pick(wrong);
    await page.see('This file is not a KidNet backup.');
    await pick(saved);
    await page.see('Restore the backup from');
    assert.equal(fake.last('backup/restore'), undefined, 'nothing is restored before it is confirmed');
    await look('system');
    await page.click('Yes, restore this backup');
    await page.see('The backup was restored.');
    await page.see('Daily Acorn stories 6');
    assert.deepEqual(fake.last('backup/restore').body, JSON.parse(fake.backupText));

    assert.deepEqual(page.problems, [], `${name}: console errors or external requests`);
    step(`passed: ${page.requestCount} requests, none external; no unexpected console messages`);
  } catch (error) {
    if (page.problems.length > 0) console.error(name, page.problems);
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
  const results = await Promise.allSettled(
    VIEWPORTS.map(async (viewport) => {
      const dataDir = join(root, viewport.join('x'));
      await mkdir(dataDir);
      await runFlow(browser, viewport, dataDir);
    }),
  );
  const failures = results.filter((result) => result.status === 'rejected');
  for (const { reason } of failures) console.error(reason);
  console.log(`${results.length - failures.length}/${results.length} viewports passed`);
  if (failures.length > 0) process.exitCode = 1;
} finally {
  await browser?.close();
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
