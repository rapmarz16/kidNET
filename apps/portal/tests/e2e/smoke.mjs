// End-to-end smoke test of the built portal and server in a real headless browser.
//   npm run build && npm run e2e -w @kidnet/portal [-- <screenshot directory>]
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { startAppliance } from './appliance.mjs';
import { Browser } from './browser.mjs';
import { writeFixturePack } from './fixture-pack.mjs';

const VIEWPORTS = [[390, 844], [768, 1024], [1280, 800]];
const PASSCODE = 'cozy-owl-7';
const MACS = { parent: '3c:22:fb:10:00:01', kid: 'a4:77:33:10:00:03', visitor: 'da:a1:19:10:00:04' };
const shots = process.argv[2] ? resolve(process.argv[2]) : null;

/** A zone where it is about noon, so that passing time never crosses midnight. `Etc` signs are reversed. */
function noonTimezone() {
  const offset = 12 - new Date().getUTCHours();
  return offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
}

async function runFlow(browser, [width, height], dataDir) {
  const name = `${width}x${height}`;
  const packsDir = join(dataDir, 'packs');
  await writeFixturePack(packsDir);
  const app = await startAppliance(dataDir, { packsDir });
  const pages = [];
  const expected = new Set();
  const step = (text) => console.log(`[${name}] ${text}`);

  const device = async (label) => {
    const page = await browser.device({
      label: `${name} ${label}`,
      origin: app.origin,
      width,
      height,
      mac: MACS[label],
      timezone: noonTimezone(),
      isExpectedFailure: (status, path) =>
        // "Who am I?" answers 401 or 403 to anyone but a child.
        (path === '/api/session/me' && (status === 401 || status === 403)) ||
        expected.has(`${status} ${path}`),
    });
    pages.push(page);
    await page.goto('/welcome');
    return page;
  };
  /** Checks the layout on every screen worth a picture. */
  const look = async (page, title) => {
    if (shots) await page.screenshot(join(shots, `${name}-${title}.png`));
    const barHeight = await page.evaluate(`document.querySelector('.topbar')?.offsetHeight ?? 0`);
    assert.ok(barHeight <= 2 * 64 + 30, `[${name}] the top bar takes more than two rows on "${title}"`);
    const overflow = await page.evaluate('document.documentElement.scrollWidth - innerWidth');
    assert.ok(overflow <= 0, `[${name}] "${title}" is ${overflow}px wider than the screen`);
  };
  const enterPin = async (page, pin) => {
    for (const digit of pin) await page.click(digit);
  };
  /** Passes virtual time. The click first keeps the child from counting as idle. */
  const play = async (page, wing, seconds) => {
    await page.click(wing);
    await page.at(`/wing/${wing.toLowerCase()}`);
    await page.evaluate('new Promise((done) => setTimeout(done, 150))');
    await app.sim('clock/advance', { seconds });
  };
  /** Virtual time also runs out the parent's 15 idle minutes, which must end at a clean sign-in. */
  const signInAgain = async (page) => {
    await page.waitFor('e2e.has("Parent passcode") || e2e.has("Live Family Board")', 'the dashboard or its sign-in');
    if (await page.evaluate('e2e.has("Parent passcode")')) {
      await page.fill('Parent passcode', PASSCODE);
      await page.click('Sign in');
    }
    await page.see('Live Family Board');
  };

  try {
    step('welcome and setup wizard');
    const parent = await device('parent');
    await parent.see('"captive": true');
    await look(parent, '01-welcome');
    await parent.click('Enter KidNet');
    await parent.at('/setup');
    await parent.fill('Your name', 'Sam');
    await parent.fill('Parent passcode', PASSCODE);
    await parent.fill('Passcode again', 'something else');
    await parent.click('Next');
    await parent.see('The two passcodes do not match.');
    await parent.fill('Passcode again', PASSCODE);
    await look(parent, '02-setup-passcode');
    await parent.click('Next');
    await parent.fill('Wi-Fi name', 'Our KidNet');
    await parent.fill('Wi-Fi password (optional)', 'cozy;fox:42');
    await parent.waitFor(`document.querySelector('.wifi-qr path').getAttribute('d').length > 1000`, 'the QR code');
    await look(parent, '03-setup-wifi');
    await parent.click('Next');
    await parent.see('Etc/GMT');
    await look(parent, '04-setup-clock');
    await parent.click('Next');
    await parent.fill('Name', 'Ada');
    await parent.fill('Birth year (optional)', String(new Date().getFullYear() - 5));
    await parent.fill('4-digit PIN', '1234');
    await parent.click('🚀');
    await look(parent, '05-setup-explorers');
    await parent.click('Add explorer');
    await parent.see('Ada 4–6');
    await parent.fill('Name', 'Ben');
    await parent.click('10–12');
    await parent.fill('4-digit PIN', '5678');
    await parent.click('Next');
    await parent.see('What’s inside');
    await look(parent, '06-setup-content');
    await parent.click('Next');
    await parent.see('Ada, Ben');
    await parent.click('Finish setup');
    await parent.see('KidNet is ready, Sam!');
    await look(parent, '07-setup-done');
    await parent.click('Open the Parent Dashboard');
    await parent.see('Live Family Board');

    step('profile rules');
    await parent.click('Profiles & Rules');
    await parent.click('Edit Ada');
    await parent.fill('Weekday minutes', '11');
    await parent.fill('Weekend minutes', '11');
    await parent.choose('Monday', 'Set hours');
    await parent.choose('Monday', 'Any time');
    await look(parent, '08-profile-editor');
    await parent.click('Save changes');
    await parent.see('Weekdays 11 min, weekends 11 min');
    await parent.click('Family Board');

    step('child sign-in');
    const kid = await device('kid');
    await kid.click('Enter KidNet');
    await kid.see('Who’s Exploring?');
    await look(kid, '10-picker');
    await kid.click('Ada');
    await kid.see('🚀');
    expected.add('401 /api/auth/kid/login');
    await enterPin(kid, '9999');
    await kid.see('That PIN is not right');
    await look(kid, '11-pin');
    await enterPin(kid, '1234');
    await kid.see('Hi, Ada! Where to?');
    await kid.see('11 min');
    await kid.see('Switch Kid');
    await look(kid, '12-home');
    const small = await kid.evaluate(`[...document.querySelectorAll('.kid :is(button, a)')]
      .filter(e2e.visible).map((el) => [e2e.text(el), el.getBoundingClientRect()])
      .filter(([, box]) => box.width < 63.9 || box.height < 63.9).map(([text]) => text)`);
    assert.deepEqual(small, [], `[${name}] Tier 1 targets under 64px`);

    step('wind-down');
    await play(kid, 'Play', 70);
    await kid.see('10 minutes left today');
    await look(kid, '13-wind-down');
    await parent.see('In Play');
    await play(kid, 'Learn', 240);
    await play(kid, 'Play', 65);
    await kid.see('5 minutes left — good moment');
    await play(kid, 'Learn', 235);
    await kid.see('1 minute left');
    assert.ok((await kid.evaluate('window.notesPlayed')) > 0, 'chimes play');

    step('sleep screen and +15m from the board');
    await play(kid, 'Play', 60);
    await kid.see('That’s all your time for today');
    await kid.see('See you tomorrow, Ada!');
    await look(kid, '14-sleep');
    await signInAgain(parent);
    await parent.see('Asleep — out of time');
    await look(parent, '15-board');
    await parent.click('Add 15 minutes for Ada');
    await parent.see('15 min bonus');
    await kid.gone('See you tomorrow');
    await kid.see('15 min');

    step('Create Wing save grace');
    for (const wing of ['Create', 'Learn', 'Create']) await play(kid, wing, 240);
    await play(kid, 'Learn', 170);
    await kid.see('1 minute left');
    await play(kid, 'Create', 20);
    await kid.see('Time is up! Let’s save your masterpiece.');
    await kid.see('Your studio is saving your work now.');
    await kid.waitFor(`/^[01]:\\d\\d$/.test(document.querySelector('.grace-clock').textContent)`, 'a live countdown');
    await look(kid, '16-save-grace');
    await app.sim('clock/advance', { seconds: 121 });
    await kid.see('See you tomorrow, Ada!');

    step('grown-up unlock on the child’s own screen');
    await kid.click('Ask a Grown-Up (+Time)');
    expected.add('401 /api/auth/parent/login');
    await kid.fill('Parent passcode', 'wrong');
    await kid.click('Add 15 minutes');
    await kid.see('That passcode is not right');
    await look(kid, '17-ask-grown-up');
    await kid.click('+30 min');
    await kid.fill('Parent passcode', PASSCODE);
    await kid.click('Add 30 minutes');
    await kid.see('30 more minutes for Ada!');
    await enterPin(kid, '1234');
    await kid.see('30 min');

    step('MAC binding');
    await signInAgain(parent);
    await parent.click('Devices');
    await parent.choose('Belongs to', 'Ada', 'Kid-Tablet');
    await look(parent, '18-devices');
    await parent.click('Save', 'Kid-Tablet');
    await parent.see('Ask me first');
    await kid.goto('/');
    await kid.see('Hi, Ada! Where to?');
    await kid.waitFor('!e2e.has("Switch Kid")', 'no Switch Kid on a bound device');
    await kid.evaluate(`fetch('/api/auth/logout', { method: 'POST' }).then(() => true)`);
    await kid.goto('/');
    await kid.see('Hi, Ada! Where to?'); // Signed back in without a PIN.
    await parent.choose('Sign-in', 'Ask for Ada’s PIN', 'Kid-Tablet');
    await parent.click('Save', 'Kid-Tablet');
    await parent.waitFor(`e2e.control('Sign-in', 'Kid-Tablet')?.value === 'pin_locked'`, 'the saved binding');
    await kid.evaluate(`fetch('/api/auth/logout', { method: 'POST' }).then(() => true)`);
    await kid.goto('/');
    await kid.see('Hi, Ada!');
    assert.ok(!(await kid.evaluate('e2e.has("Ben") || e2e.has("That’s not me")')), 'siblings are hidden');
    await enterPin(kid, '1234');
    await kid.see('Hi, Ada! Where to?');

    step('Pause All');
    await parent.click('Family Board');
    await parent.click('Pause All');
    await parent.see('Everyone is paused');
    await kid.see('Paused by a grown-up — see you soon!');
    await look(kid, '19-paused');
    await parent.click('Resume All');
    await kid.see('Hi, Ada! Where to?');

    step('bedtime and accessibility');
    await parent.click('Profiles & Rules');
    await parent.click('Edit Ada');
    await parent.choose('Monday', 'Closed');
    await parent.click('Copy Monday to every day');
    await parent.check('Show time as a ring, without numbers');
    await parent.check('Easier-to-read letters and spacing');
    await parent.click('Save changes');
    await kid.see('KidNet is sleeping right now.');
    await kid.click('Ask a Grown-Up (+Time)');
    await kid.fill('Parent passcode', PASSCODE);
    await kid.click('Add 15 minutes');
    await kid.see('15 more minutes for Ada!');
    await enterPin(kid, '1234');
    await kid.see('Hi, Ada! Where to?');
    assert.equal(await kid.evaluate(`document.querySelector('.pill').innerText.trim()`), '', 'the time has no digits');
    assert.equal(await kid.evaluate(`document.querySelectorAll('.easy-read').length`), 1);
    await look(kid, '19b-easy-read');

    step('unknown devices, approval and blocking');
    await parent.click('Devices');
    await parent.click('Ask me first');
    await parent.see('New devices show a code');
    const visitor = await device('visitor');
    await visitor.goto('/');
    await visitor.see('Waiting for a grown-up');
    await look(visitor, '20-pending');
    const code = await visitor.evaluate(`document.querySelector('.pairing').textContent`);
    await parent.click('Refresh');
    await parent.see(code);
    await parent.click('Approve', 'Visitor-Laptop');
    await visitor.see('Who’s Exploring?');
    await visitor.click('Ben');
    expected.add('429 /api/auth/kid/login');
    for (let i = 0; i < 5; i++) {
      await visitor.waitFor(`!!e2e.find('button', '1')`, 'the keypad');
      await enterPin(visitor, '0000');
      await visitor.see('That PIN is not right');
      await visitor.gone('1 of 4');
    }
    await enterPin(visitor, '0000');
    await visitor.see('Too many tries. You can try again in 0:');
    await parent.click('Block', 'Visitor-Laptop');
    await parent.see('Blocked');
    await visitor.goto('/');
    await visitor.see('This device is taking a break');

    step('clock drift, health and audit log');
    await app.sim('clock', { offsetMs: -3 * 60 * 60_000 });
    await parent.click('Family Board');
    await signInAgain(parent);
    await parent.click('System Health');
    await parent.see('behind this device');
    await look(parent, '21-drift');
    await parent.click('Sync Clock to This Device');
    await parent.gone('Bedtimes and daily limits will be off');
    await parent.see('Gave bonus time');
    await parent.click('USB & Maintenance');
    await parent.see('mock drive');
    await parent.click('Creations');
    await parent.see('No creations yet.');

    step('real Phase 4 catalog, thumbnails, favorites, story reader, credits and curation');
    await kid.goto('/wing/learn');
    await kid.see('Star Counter');
    await kid.see('The Moon Fox');
    assert.equal(await kid.evaluate('e2e.has("Orbit Lab")'), false, 'Tier-1 Ada must not see Tier-3 Orbit Lab');
    await kid.waitFor(
      `(() => {
        const img = document.querySelector('img[src="/apps/star-counter/star-counter/thumb.svg"]');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      })()`,
      'real pack thumbnail to load',
    );
    await look(kid, '22b-real-learn');

    // Favorites persist across a full reload.
    await kid.click('Star Counter: favorite');
    await kid.see('Your favorites');
    await kid.goto('/wing/learn');
    await kid.see('Your favorites');
    await kid.waitFor(
      `document.querySelector('button[aria-label="Star Counter: favorite"]')?.getAttribute('aria-pressed') === 'true'`,
      'favorite to persist after reload',
    );

    // Distraction-free Story Reader + chapter navigation + bookmark persistence across reload.
    await kid.click('The Moon Fox');
    await kid.at('/story/moon-fox');
    await kid.see('The Moon Fox');
    await kid.see('by Nora Reed');
    await kid.see('Early Reader');
    await kid.see('Chapter 1 of 2');
    await kid.see('glowing lantern');
    await look(kid, '22c-story-reader');
    const smallStory = await kid.evaluate(`[...document.querySelectorAll('.kid :is(button, a)')]
      .filter(e2e.visible).map((el) => [e2e.text(el), el.getBoundingClientRect()])
      .filter(([, box]) => box.width < 63.9 || box.height < 63.9).map(([text]) => text)`);
    assert.deepEqual(smallStory, [], `[${name}] Story Reader Tier 1 targets under 64px`);
    await kid.click('Large');
    await kid.click('Next chapter');
    await kid.see('Chapter 2 of 2');
    await kid.see('silver hill');
    await kid.see('Place saved');
    await kid.goto('/story/moon-fox');
    await kid.see('Chapter 2 of 2');
    await kid.see('silver hill');
    await kid.click('Back to Learn');
    await kid.at('/wing/learn');

    // Real credits list the installed pack and SPDX licenses.
    await kid.click('Credits');
    await kid.see('Fixture Starter Pack');
    await kid.see('CC-BY-4.0');
    await kid.see('MIT');

    // Real admin content curation and per-child overrides.
    await parent.click('Content Library');
    await parent.see('Select all 3');
    await parent.see('Fixture Starter Pack');
    await parent.see('Orbit Lab');
    await parent.choose('Orbit Lab for Ada', 'Allow');
    await parent.waitFor(`e2e.control('Orbit Lab for Ada')?.value === 'allow'`, 'override allow saved');
    await kid.goto('/wing/learn');
    await kid.see('Orbit Lab');
    await parent.choose('Orbit Lab for Ada', 'Follow rules');
    await parent.waitFor(`e2e.control('Orbit Lab for Ada')?.value === ''`, 'override removed');
    await kid.goto('/wing/learn');
    await kid.see('Star Counter');
    assert.equal(await kid.evaluate('e2e.has("Orbit Lab")'), false, 'Orbit Lab hidden again after removing override');

    await parent.check('Star Counter');
    await parent.click('Turn off for everyone');
    await parent.see('Off for everyone');
    await kid.goto('/wing/learn');
    await kid.see('The Moon Fox');
    assert.equal(await kid.evaluate('e2e.has("Star Counter")'), false, 'Star Counter hidden when disabled globally');
    await parent.check('Star Counter Off for everyone');
    await parent.click('Turn on');
    await parent.gone('Off for everyone');

    step('simulator panel');
    await parent.click('Dev network simulator');
    await parent.see('Browse as');
    await look(parent, '22-simulator');
    await parent.click('Dev network simulator');

    step('browsing at scale, with a stand-in catalog');
    app.useFakeCatalog = true;
    await kid.goto('/wing/play');
    await kid.see('Featured today');
    await kid.see('Everything (120)');
    await look(kid, '23-wing');
    await kid.check('Touch Friendly');
    await kid.see('Everything (96)');
    await kid.click('Retro & Flash');
    await kid.see('Found (32)');
    await kid.click('All');
    await kid.fill('Search Play', 'quest 42');
    await kid.see('Found (3)'); // 42, 422 and 426.
    await kid.click('Pickle Quest 42: favorite');
    await kid.fill('Search Play', '');
    await kid.see('Your favorites');
    await kid.fill('Search everything', 'quest 42');
    await kid.at('/search');
    await kid.see('Search: quest 42');
    await look(kid, '23b-search');
    assert.equal(await kid.evaluate('document.activeElement.value'), 'quest 42', 'typing keeps the focus');
    await kid.evaluate('document.activeElement.blur()');
    await look(kid, '23c-search-results');
    await kid.goto('/search?q=no-such-thing');
    await kid.see('Nothing matches');
    await kid.click('Learn');
    await kid.at('/wing/learn');
    assert.equal(await kid.evaluate(`e2e.control('Search everything').value`), '', 'leaving clears the search');
    await kid.click('Credits');
    await kid.see('Many kind people');
    await parent.click('Family Board');
    await parent.click('Content Library');
    await parent.see('Select all 480');
    await parent.choose('Wing', 'Play');
    await parent.check('Select all 120');
    await parent.see('120 selected');
    await look(parent, '24-library');

    step('locking the dashboard');
    await parent.click('Lock');
    await parent.see('Forgot the passcode?');

    for (const page of pages) {
      assert.deepEqual(page.problems, [], `${page.label}: console errors or external requests`);
    }
    const requests = pages.reduce((sum, page) => sum + page.requestCount, 0);

    // Restarting drops live connections, which browsers log, so this comes after the console check.
    step('physical passcode reset');
    await app.resetPasscode();
    await parent.goto('/');
    await parent.see('Choose a new parent passcode');
    await parent.fill('Parent passcode', 'brand-new-1');
    await parent.fill('Passcode again', 'brand-new-1');
    await parent.click('Save passcode');
    await parent.at('/parent');
    await parent.see('Live Family Board');
    await parent.see('Ada');
    step(`passed: ${requests} requests, none external; no unexpected console messages`);
  } catch (error) {
    for (const page of pages) {
      if (shots) await page.screenshot(join(shots, `${page.label.replace(' ', '-')}-failed.png`)).catch(() => {});
      if (page.problems.length > 0) console.error(page.label, page.problems);
    }
    throw error;
  } finally {
    await app.stop();
  }
}

const root = await mkdtemp(join(tmpdir(), 'kidnet-e2e-'));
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
