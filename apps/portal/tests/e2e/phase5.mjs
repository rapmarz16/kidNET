// End-to-end verification of Phase 5 (Create, Play & LAN Arcade, Explore, Portal integration).
//   npm run build && npm run e2e:phase5 -w @kidnet/portal
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageBuiltinPacks } from '../../../../scripts/stage-builtin-packs.mjs';
import { startAppliance } from './appliance.mjs';
import { Browser } from './browser.mjs';

const PASSCODE = 'cozy-owl-7';
const MACS = {
  parent: '3c:22:fb:20:00:01',
  ada: 'a4:77:33:20:00:02',
  ben: 'a4:77:33:20:00:03',
};

function noonTimezone() {
  const offset = 12 - new Date().getUTCHours();
  return offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
}

async function runPhase5E2E(browser, dataDir) {
  const packsDir = join(dataDir, 'packs');
  const staged = stageBuiltinPacks(packsDir);
  for (const required of ['create-studios', 'explore-starter', 'play-arcade', 'play-starter']) {
    assert.ok(staged.includes(required), `expected built-in pack "${required}" to be staged`);
  }

  const app = await startAppliance(dataDir, { packsDir });
  const pages = [];
  const step = (text) => console.log(`[phase5] ${text}`);

  const device = async (label) => {
    const page = await browser.device({
      label,
      origin: app.origin,
      width: 1280,
      height: 800,
      mac: MACS[label],
      timezone: noonTimezone(),
      isExpectedFailure: (status, path) =>
        path === '/api/session/me' && (status === 401 || status === 403),
      // Chromium always logs an advisory warning for `sandbox allow-scripts allow-same-origin` on /apps/*.
      isExpectedLog: ({ source, level, text, url = '' }) =>
        source === 'security' &&
        level === 'warning' &&
        text.includes('allow-scripts and allow-same-origin') &&
        new URL(url).pathname.startsWith('/apps/'),
    });
    pages.push(page);
    await page.goto('/welcome');
    return page;
  };

  const enterPin = async (page, pin) => {
    for (const digit of pin) await page.click(digit);
  };

  const signInParent = async (page) => {
    await page.goto('/parent/creations');
    await page.waitFor('e2e.has("Parent passcode") || e2e.has("Creations Gallery")', 'parent creations or sign-in');
    if (await page.evaluate('e2e.has("Parent passcode")')) {
      await page.fill('Parent passcode', PASSCODE);
      await page.click('Sign in');
    }
    await page.see('Creations Gallery');
  };

  const drawStrokeOnCanvas = async (page, dx = 80) => {
    const box = await page.waitFor(
      `(() => {
        const el = document.querySelector('canvas[aria-label="Painting canvas"]');
        if (!el) return null;
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        return r.width > 0 ? { x: r.x + r.width * 0.3, y: r.y + r.height * 0.35 } : null;
      })()`,
      'painting canvas',
    );
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + dx, y: box.y + 40, button: 'left', buttons: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x + dx, y: box.y + 40, button: 'left', clickCount: 1 });
  };

  try {
    step('setup household with Ada (tier 2) and Ben (tier 3)');
    const parent = await device('parent');
    await parent.click('Enter KidNet');
    await parent.at('/setup');
    await parent.fill('Your name', 'Sam');
    await parent.fill('Parent passcode', PASSCODE);
    await parent.fill('Passcode again', PASSCODE);
    await parent.click('Next');
    await parent.fill('Wi-Fi name', 'Our KidNet');
    await parent.click('Next');
    await parent.click('Next');
    await parent.fill('Name', 'Ada');
    await parent.click('7–9');
    await parent.fill('4-digit PIN', '1234');
    await parent.click('Add explorer');
    await parent.see('Ada 7–9');
    await parent.fill('Name', 'Ben');
    await parent.click('10–12');
    await parent.fill('4-digit PIN', '5678');
    await parent.click('Next');
    await parent.click('Next');
    await parent.click('Finish setup');
    await parent.click('Open the Parent Dashboard');
    await parent.see('Live Family Board');

    // Give Ada a short 3-minute quota so one advance (< 5m idle timeout) triggers grace_2m cleanly.
    await parent.click('Profiles & Rules');
    await parent.click('Edit Ada');
    await parent.fill('Weekday minutes', '3');
    await parent.fill('Weekend minutes', '3');
    await parent.click('Save changes');
    await parent.click('Family Board');

    step('sign in Ada and Ben on separate devices');
    const ada = await device('ada');
    await ada.click('Enter KidNet');
    await ada.click('Ada');
    await enterPin(ada, '1234');
    await ada.see('Hi, Ada! Where to?');

    const ben = await device('ben');
    await ben.click('Enter KidNet');
    await ben.click('Ben');
    await enterPin(ben, '5678');
    await ben.see('Hi, Ben! Where to?');

    // --- 1. Create Wing ----------------------------------------------------------------
    step('Create Wing: Story Book export allows Print and Download under sandbox CSP');
    await ada.goto('/apps/studio-story-book/story-book/index.html');
    await ada.see('Story Book Studio');
    await ada.click('🖼 Export');
    await ada.see('Your book is ready');
    await ada.see('Print');
    await ada.see('Download book');
    assert.equal(
      await ada.evaluate('e2e.has("use Print in your browser")'),
      false,
      'allow-modals must enable the Print button instead of the blocked-sandbox message',
    );
    await ada.click('✕ Close');

    step('Create Wing: Paint Studio draw -> export PNG button active -> grace_2m auto-save -> pin to Fridge');
    await ada.goto('/apps/studio-paint/paint/index.html');
    await ada.see('Paint & Pixel Studio');
    await ada.fill('Name of your work', 'Sunny Fox');
    await drawStrokeOnCanvas(ada, 90);
    await ada.click('🖼 Export');
    await ada.see('Your picture is ready');
    await ada.see('Download PNG');
    await ada.click('✕ Close');
    await ada.see('Saved ✓');

    // Draw another stroke so the painting is unsaved, then run out Ada's 3-minute quota to trigger grace_2m.
    await drawStrokeOnCanvas(ada, 140);
    await ada.see('Not saved yet');
    await app.sim('clock/advance', { seconds: 185 });
    await ada.see('Time is up! Let’s save your masterpiece.');
    await ada.see('Your work is saved. See you next time!');

    // Parent grants Ada +30 bonus minutes so she can pin to Fridge and play.
    await parent.goto('/parent');
    await parent.waitFor('e2e.has("Parent passcode") || e2e.has("Live Family Board")', 'parent board');
    if (await parent.evaluate('e2e.has("Parent passcode")')) {
      await parent.fill('Parent passcode', PASSCODE);
      await parent.click('Sign in');
    }
    await parent.see('Live Family Board');
    await parent.click('Add 15 minutes for Ada');
    await parent.click('Add 15 minutes for Ada');
    await ada.gone('Time is up! Let’s save your masterpiece.');

    await ada.click('📌 Pin to Fridge');
    await ada.see('On the Fridge');

    // Parent verifies Sunny Fox appears in /parent/creations with a real thumbnail.
    await signInParent(parent);
    await parent.see('Sunny Fox');
    await parent.waitFor(
      `(() => {
        const img = document.querySelector('img.creation-thumb');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      })()`,
      'creation gallery thumbnail to load',
    );
    await parent.click('View & Export', 'Sunny Fox');
    await parent.see('Download JSON');
    await parent.click('Close');
    await parent.see('The Family Fridge');

    // --- 2. Play Wing & LAN Arcade -----------------------------------------------------
    step('Play Wing: two devices play a complete Four in a Row LAN match over /ws/arcade/:roomId');
    await ada.goto('/apps/four-in-a-row/four-in-a-row/index.html');
    await ada.see('Four in a Row');
    await ada.click('Start a new room');
    const roomCode = await ada.waitFor(`document.querySelector('.code')?.textContent?.trim()`, 'room code');
    assert.match(roomCode, /^[A-Z2-9]{4,8}$/);

    await ben.goto('/apps/four-in-a-row/four-in-a-row/index.html');
    await ben.see('Four in a Row');
    await ben.fill('Room code', roomCode);
    await ben.click('Join');
    await ben.see("I'm ready!");
    await ben.click("I'm ready!");
    await ada.click('Start the game');

    // Wait until the board is active on both devices, then play 7 drops (col 1 vs col 2) until win.
    await Promise.all([
      ada.waitFor(`document.querySelectorAll('.four .column').length === 7`, 'Ada board'),
      ben.waitFor(`document.querySelectorAll('.four .column').length === 7`, 'Ben board'),
    ]);

    const adaFirst = await ada.waitFor(
      `(() => {
        const text = document.querySelector('.stage .status')?.textContent ?? '';
        if (text.includes('Your turn!')) return 'ada';
        if (text.includes('thinking')) return 'ben';
        return null;
      })()`,
      'first turn indicator',
    );
    const players = adaFirst === 'ada' ? [ada, ben] : [ben, ada];
    const [winner, runnerUp] = players;
    for (let turn = 0; turn < 7; turn++) {
      const current = players[turn % 2];
      const colIndex = turn % 2; // Winner stacks col 0 (4 high), runner-up stacks col 1 (3 high).
      await current.waitFor(`document.querySelector('.stage .status')?.textContent?.includes('Your turn!')`, `turn ${turn + 1}`);
      await current.evaluate(`document.querySelectorAll('.four .column')[${colIndex}].click()`);
    }
    await winner.see('You won!');
    await runnerUp.see('won. Good game!');

    step('Play Wing: starter game (Memory Match) score submission and Cozy Mode toggle');
    await ada.goto('/apps/memory-match/memory-match/index.html');
    await ada.see('Memory Match');
    await ada.click('▶ Play');
    await ada.waitFor(`document.querySelectorAll('[aria-label="Cards"] button').length === 12`, '12 memory cards');

    // Reveal every card in pairs to learn positions, then match every remaining pair.
    const seen = new Map();
    const matched = new Set();
    const flip = async (index) => {
      await ada.evaluate(`document.querySelectorAll('[aria-label="Cards"] button')[${index}].click()`);
      const label = await ada.evaluate(`document.querySelectorAll('[aria-label="Cards"] button')[${index}].getAttribute('aria-label')`);
      const name = /: (.+)$/.exec(label ?? '')?.[1] ?? '';
      return name;
    };
    for (let i = 0; i < 12; i += 2) {
      const aName = await flip(i);
      const bName = await flip(i + 1);
      if (aName === bName) {
        matched.add(aName);
      } else {
        seen.set(aName, [...(seen.get(aName) ?? []), i]);
        seen.set(bName, [...(seen.get(bName) ?? []), i + 1]);
      }
    }
    for (const [name, indices] of seen) {
      if (matched.has(name)) continue;
      await flip(indices[0]);
      await flip(indices[1]);
    }
    await ada.see('All 6 pairs!');
    await ada.see('🥇 Ada');
    await ada.click('🧸 Cozy Mode: hide everyone’s scores');
    await ada.see('🧸 Cozy Mode is on: just playing');
    await ada.gone('🥇 Ada');
    await ada.click('🧸 Cozy Mode is on: just playing');
    await ada.see('🥇 Ada');

    // --- 3. Explore Wing ---------------------------------------------------------------
    step('Explore Wing: two devices see pinned creation & live magnet sync on The Family Fridge');
    await ada.goto('/apps/family-fridge/fridge/index.html');
    await ben.goto('/apps/family-fridge/fridge/index.html');
    await Promise.all([
      ada.see('Everyone at home sees this fridge'),
      ben.see('Everyone at home sees this fridge'),
    ]);
    await Promise.all([ada.see('Sunny Fox'), ben.see('Sunny Fox')]);
    await ben.waitFor(
      `(() => {
        const img = document.querySelector('#door .pin img');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      })()`,
      'Ben sees Ada’s pinned creation thumbnail on the Fridge',
    );

    // Ada sticks the "pizza" magnet -> Ben sees it live over /ws/fridge.
    await ada.evaluate(`[...document.querySelectorAll('#tray button')].find((b) => b.textContent.trim() === 'pizza').click()`);
    await ben.waitFor(
      `[...document.querySelectorAll('#door .magnet')].some((el) => el.textContent.trim() === 'pizza')`,
      'live pizza magnet sync on Ben’s Fridge',
    );

    const dragTrayToDoor = async (page, findButtonJs, fx, fy) => {
      await page.evaluate(`(() => {
        const btn = ${findButtonJs};
        const r = btn?.getBoundingClientRect();
        if (r && r.bottom > innerHeight - 16) scrollBy(0, Math.ceil(r.bottom - innerHeight + 24));
        else if (r && r.top < 16) scrollBy(0, Math.floor(r.top - 24));
      })()`);
      const coords = await page.evaluate(`(() => {
        const btn = ${findButtonJs};
        const door = document.getElementById('door');
        const frame = document.getElementById('door-scroll');
        const btnRect = btn?.getBoundingClientRect();
        const doorRect = door?.getBoundingClientRect();
        const frameRect = frame?.getBoundingClientRect();
        if (!btnRect || !doorRect || !frameRect || btnRect.width === 0 || doorRect.width === 0) return null;
        const endX = ${fx === null ? 'btnRect.left + btnRect.width / 2 + 24' : `doorRect.left + doorRect.width * ${fx}`};
        const endY = ${fy === null ? 'btnRect.top + btnRect.height / 2 + 12' : `doorRect.top + doorRect.height * ${fy}`};
        return {
          startX: btnRect.left + btnRect.width / 2,
          startY: btnRect.top + btnRect.height / 2,
          endX,
          endY,
          btnTop: btnRect.top,
          btnBottom: btnRect.bottom,
          frameTop: frameRect.top,
          frameBottom: frameRect.bottom,
          innerHeight,
        };
      })()`);
      assert.ok(coords, 'drag source and fridge door must be visible');
      assert.ok(coords.startY >= 0 && coords.startY <= coords.innerHeight, `drag source offscreen: ${JSON.stringify(coords)}`);
      if (fx !== null && fy !== null) {
        assert.ok(coords.endY >= Math.max(0, coords.frameTop) && coords.endY <= Math.min(coords.innerHeight, coords.frameBottom), `drop target offscreen: ${JSON.stringify(coords)}`);
      }
      await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: coords.startX, y: coords.startY, button: 'left', clickCount: 1 });
      const steps = 8;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await page.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: coords.startX + (coords.endX - coords.startX) * t,
          y: coords.startY + (coords.endY - coords.startY) * t,
          button: 'left',
          buttons: 1,
        });
      }
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: coords.endX, y: coords.endY, button: 'left', clickCount: 1 });
    };

    // Dragging "moon" from the drawer onto the door places it at the drop point and syncs live.
    await dragTrayToDoor(ada, `[...document.querySelectorAll('#tray button')].find((b) => b.textContent.trim() === 'moon')`, 0.22, 0.28);
    await Promise.all([
      ada.waitFor(`[...document.querySelectorAll('#door .magnet')].filter((el) => el.textContent.trim() === 'moon').length === 1`, 'Ada moon magnet'),
      ben.waitFor(`[...document.querySelectorAll('#door .magnet')].filter((el) => el.textContent.trim() === 'moon').length === 1`, 'Ben moon magnet'),
    ]);
    await ada.evaluate('new Promise((r) => setTimeout(r, 80))');
    assert.equal(
      await ada.evaluate(`[...document.querySelectorAll('#door .magnet')].filter((el) => el.textContent.trim() === 'moon').length`),
      1,
      'dragging from drawer must not double-add via click',
    );
    const moonTransform = await ada.evaluate(`[...document.querySelectorAll('#door .magnet')].find((el) => el.textContent.trim() === 'moon').style.transform`);
    const moonMatch = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(moonTransform);
    assert.ok(moonMatch, `expected translate() transform on moon magnet, got "${moonTransform}"`);
    assert.ok(Math.abs(Number(moonMatch[1]) - 220) <= 20, `expected moon posX near 220, got ${moonMatch[1]}`);
    assert.ok(Math.abs(Number(moonMatch[2]) - 179.2) <= 20, `expected moon posY near 179.2, got ${moonMatch[2]}`);

    // Dragging "cat" and releasing outside the door cancels cleanly.
    await dragTrayToDoor(ada, `[...document.querySelectorAll('#tray button')].find((b) => b.textContent.trim() === 'cat')`, null, null);
    await ada.evaluate('new Promise((r) => setTimeout(r, 120))');
    assert.equal(
      await ada.evaluate(`[...document.querySelectorAll('#door .magnet')].filter((el) => el.textContent.trim() === 'cat').length`),
      0,
      'dropping outside the fridge door must cancel without adding',
    );

    // Dragging a sticker from the Stickers tab onto the door works and syncs live.
    await ada.click('Stickers');
    await ada.waitFor(`!!document.querySelector('#tray button[aria-label="Gold star"]')`, 'Gold star sticker button');
    await dragTrayToDoor(ada, `document.querySelector('#tray button[aria-label="Gold star"]')`, 0.72, 0.32);
    await Promise.all([
      ada.waitFor(`!!document.querySelector('#door .sticker[aria-label="Sticker: Gold star"]')`, 'Ada Gold star sticker'),
      ben.waitFor(`!!document.querySelector('#door .sticker[aria-label="Sticker: Gold star"]')`, 'Ben Gold star sticker'),
    ]);

    step('Explore Wing: Daily Acorn kid submission -> parent approval -> published for family');
    await ada.goto('/apps/daily-acorn/acorn/index.html');
    await ada.see('The Daily Acorn');
    await ada.click('Write for The Daily Acorn');
    await ada.fill('Title', 'Our Robot Cat');
    await ada.fill('Your story', 'We built a cardboard robot cat that purrs softly.');
    await ada.click('Send to the editor');
    await ada.see('Sent to the editor!');
    await ada.click('Close');

    await signInParent(parent);
    await parent.see('Our Robot Cat');
    await parent.click('Approve', 'Our Robot Cat');
    await parent.gone('Our Robot Cat');

    await ben.goto('/apps/daily-acorn/acorn/index.html');
    await ben.see('Written by our family');
    await ben.see('Our Robot Cat');
    await ben.see('cardboard robot cat');

    step('Explore Wing: Pocket Museum (Dino Bone Hall) and Offline World Atlas');
    await ben.goto('/apps/pocket-museum-dinosaurs/museums/dinosaurs/index.html');
    await ben.see('Dino Bone Hall');
    await ben.see('Walk through time');
    await ben.see('Dig site');

    await ben.goto('/apps/offline-atlas/atlas/index.html');
    await ben.see('Offline World Atlas');
    await ben.click('World capitals');
    await ben.click('Zoom in');

    step('Kid Home: Surprise Me! launches a permitted activity');
    await ben.goto('/');
    await ben.see('Hi, Ben! Where to?');
    await ben.click('Surprise Me!');
    await ben.waitFor(
      `location.pathname.startsWith('/apps/') || location.pathname.startsWith('/story/')`,
      'Surprise Me! to launch a permitted item',
    );

    for (const page of pages) {
      assert.deepEqual(page.problems, [], `${page.label}: console errors or external requests`);
    }
    const requests = pages.reduce((sum, page) => sum + page.requestCount, 0);
    step(`passed: ${requests} requests across ${pages.length} devices, 0 external, 0 unexpected console errors`);
  } catch (error) {
    for (const page of pages) {
      if (page.problems.length > 0) console.error(page.label, page.problems);
    }
    throw error;
  } finally {
    await app.stop();
  }
}

const root = await mkdtemp(join(tmpdir(), 'kidnet-e2e-phase5-'));
let browser;
try {
  browser = await Browser.launch(join(root, 'browser'));
  console.log(`Using ${browser.name}`);
  const dataDir = join(root, 'appliance');
  await mkdir(dataDir);
  const started = Date.now();
  await runPhase5E2E(browser, dataDir);
  console.log(`Phase 5 E2E passed in ${Math.round((Date.now() - started) / 1000)}s`);
} finally {
  await browser?.close();
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
