import { Geometry, Mesh, Node, box, clamp, computed, cylinder, drawn, lerp3, mix, noise, rgb, scale, sheet } from '../shared/engine3d.js';
import { button, choices, drawing, el, startLab } from '../shared/kidnet-lab3d.js';
import { DEFAULT_TITLE, SculptureStore } from './sculpture-store.js';
import { STARTERS } from './starters.js';
import { PALETTE, SIZE, at, boundsOf, countOf, faces, fill, get, isInside, march, mirrorOf } from './voxels.js';

const UNIT = 0.2;
const HALF = (SIZE * UNIT) / 2;
const COLORS = [[0, 0, 0], ...PALETTE.map(([color]) => rgb(color))];
const TOOLS = [
  ['build', 'Build', '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" fill="currentColor" opacity=".35"/><path d="M12 3l8 4.5-8 4.5-8-4.5zM4 7.5v9l8 4.5 8-4.5v-9M12 12v9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'],
  ['paint', 'Paint', '<path d="M14.5 4.5l5 5-7.5 7.5-5-5z" fill="currentColor" opacity=".35" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 12l5 5c-1.5 3-5 3.5-8 3 1.5-1.5 0-5 3-8z" fill="currentColor"/>'],
  ['fill', 'Fill', '<path d="M11 4l8 8-7 7-8-7.500z" fill="currentColor" opacity=".35"/><path d="M8 3l11 10-7 7-8.5-8zM20 16c1.5 2 1.5 4 0 4s-1.5-2 0-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'],
  ['carve', 'Carve', '<path d="M5 19l8-8 2 2-8 8H5z" fill="currentColor" opacity=".4"/><path d="M13 7l4 4 3-3-4-4zM13 7l-8.5 8.500V20H9l8-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'],
  ['pick', 'Pick color', '<path d="M5 19l1-4 8-8 3 3-8 8z" fill="currentColor" opacity=".35" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 5l7 7M15 6l2-2c1.5-1.5 4.5 1.5 3 3l-2 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'],
  ['turn', 'Turn', '<path d="M20 12c0 2-3.6 3.6-8 3.600S4 14 4 12s3.6-3.6 8-3.600c2 0 3.9.3 5.3.900M17.8 5.500v4h-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'],
];
const LIGHTS = {
  day: {
    sky: { top: '#7cc4ee', middle: '#cdebf5', bottom: '#f4ecd6', glow: null },
    light: { position: [5, 9, 6], color: '#fff3da', strength: 1.35, ambient: 0.72, sky: '#d6ecff', ground: '#cbb795' },
    table: '#f3e3c8', board: '#ffffff',
  },
  sunset: {
    sky: { top: '#4a3f8c', middle: '#f08a6e', bottom: '#ffd08a', glow: null },
    light: { position: [-8, 3.6, 5], color: '#ffa262', strength: 1.7, ambient: 0.62, sky: '#a59cff', ground: '#c2706a' },
    table: '#e2a98a', board: '#ffd9c2',
  },
  studio: {
    sky: { top: '#1d2233', middle: '#39415c', bottom: '#59607a', glow: null },
    light: { position: [3.5, 9, 4], color: '#ffffff', strength: 1.65, ambient: 0.5, sky: '#c9d6ff', ground: '#4c5068' },
    table: '#5a6079', board: '#aab2cc',
  },
};

let tool = 'build';
let color = 9;
let brush = 1;
let isMirrored = false;
let store = null;
let draft = null;
let needsMesh = true;
let isPortrait = false;
const used = { placed: 0, mirrored: 0, colors: new Set(), carved: 0 };

const lab = startLab({
  slug: 'voxel-sculptor-3d', wing: 'create', title: '3D Voxel Block Sculptor', look: 'day', mood: 'workshop', bigTargets: true,
  helpText: 'Tap or drag to build · Drag the background to turn',
  onWindDown: (level) => {
    if (level === 'grace_2m') {
      void store.startGrace().then((isSaved) => lab.setBanner(isSaved ? 'Time is up. Your sculpture is saved. See you next time!' : 'Time is up. Saving your sculpture…'));
    } else {
      store.isGrace = false;
      void store.save();
    }
  },
  onStatus: (status) => {
    store.isGrace = false;
    if (status === 'signed_out') return void store.signedOut();
    if (store.isSignedOut) return undefined;
    lab.showRest(status, noteOf());
    if (status === 'active' && store.isDirty) void store.save();
    return undefined;
  },
  beforeLeave: async () => (await store.save()) || ask('This isn’t saved yet. Leave it behind?', 'Leave it'),
  stage: {
    camera: { yaw: 0.6, pitch: 0.5, distance: 10.2, minDistance: 2, maxDistance: 20, minPitch: 0.04, maxPitch: 1.5, target: [0, 1.7, 0], spin: 0 },
    world: { shadow: { center: [0, 1.6, 0], radius: 5.2, detail: 2048 }, fog: { color: '#d9ecf0', density: 0.02 } },
  },
  missions: [
    { ask: 'Build with 10 blocks.', hints: ['Pick a color and tap the board.', 'Tap a block to put another one on top. Drag to place a whole row!'], on: { build: () => used.placed >= 10 }, done: 'Every sculpture starts with a few blocks. These little cubes are called voxels.' },
    { ask: 'Turn on the mirror and build both sides at once.', hints: ['Press “Mirror”.', 'Place a few blocks on one side and watch the other side.'], on: { build: () => used.mirrored >= 4 }, done: 'Two matching halves make symmetry. Faces, butterflies and rockets have it too!' },
    { ask: 'Use 4 different colors.', hints: ['Pick a new color, then build with it.', 'You can also paint blocks that are already there.'], on: { build: () => used.colors.size >= 4, paint: () => used.colors.size >= 4 }, done: 'Colorful! Try a light and a dark shade side by side to make things look rounder.' },
    { ask: 'Carve away 5 blocks.', hints: ['Press “Carve” and tap a block.', 'Carve a door, a window or a mouth.'], on: { carve: () => used.carved >= 5 }, done: 'Sculptors carve statues out of stone just like this: by taking away what is not needed.' },
    { ask: 'Build something 8 blocks tall.', hints: ['Stack blocks on top of each other.', 'Zoom out if you run out of space.'], on: { build: () => (boundsOf(cellsNow())?.[1][1] ?? 0) >= 8 }, done: 'Wow, a tower! Wide at the bottom and narrow at the top looks steady.' },
    { ask: 'Give your sculpture a sunset, then take a photo.', hints: ['Press “Sunset” under “Light”.', 'Now press “Photo”.'], on: { photo: (light) => light === 'sunset' || 'Nice photo! Now try it with the sunset light.' }, done: 'Artists call it the golden hour: low, warm light makes long shadows and strong shapes.' },
  ],
});
const { stage, audio } = lab;

// --- The board --------------------------------------------------------------------------------

const table = stage.add(new Mesh(sheet(70, 70, 8, 8), { rough: 0.95, shine: 0.2 }, { position: [0, -0.42, 0], order: -4 }));
const plinth = stage.add(new Mesh(cylinder(3.72, 3.86, 0.3, 56), { color: '#9a7350', rough: 0.45 }, { position: [0, -0.26, 0], order: -3 }));
const grid = drawn(1024, 1024, (context, width) => {
  context.fillStyle = '#e9eef0';
  context.fillRect(0, 0, width, width);
  const cell = width / SIZE;
  for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) {
    context.fillStyle = (x + y) % 2 ? '#dbe4e8' : '#edf2f3';
    context.fillRect(x * cell, y * cell, cell, cell);
  }
  context.strokeStyle = '#b3c4cb';
  context.lineWidth = 2;
  for (let i = 0; i <= SIZE; i++) {
    context.lineWidth = i % 12 === 0 ? 6 : i % 4 === 0 ? 3 : 1;
    context.strokeRect(-9, i * cell, width + 18, 0.01);
    context.strokeRect(i * cell, -9, 0.01, width + 18);
  }
}, { softWidth: 24 });
const board = stage.add(new Mesh(sheet(HALF * 2, HALF * 2, 12, 12), { map: grid, rough: 0.7, shine: 0.5 }, { position: [0, 0, 0], order: -1 }));
const frame = stage.add(new Mesh(box(HALF * 2 + 0.24, 0.16, HALF * 2 + 0.24, 0.05), { color: '#f4f7f8', rough: 0.5 }, { position: [0, -0.085, 0], order: -2 }));
const mirrorLine = stage.add(new Mesh(box(0.03, 0.012, HALF * 2 + 0.24), { color: '#ff4f9a', emissive: '#d42a78', casts: false }, { position: [0, 0.008, 0], visible: false }));
for (const one of [table, plinth, board, frame, mirrorLine]) one.isPickable = false;

/** Every block gets soft edges and a hint of grain, so it feels like something you could pick up. */
const blockSkin = computed(128, 128, (u, v) => {
  const edge = Math.min(u, v, 1 - u, 1 - v);
  const lit = edge < 0.05 ? (Math.min(u, v) === edge ? 1.0 : 0.8) : edge < 0.09 ? 0.96 : 0.92;
  const value = lit - noise(u * 26, v * 26, 3) * 0.035;
  return [value, value, value];
}, { softWidth: 2 });

const model = stage.add(new Node({ size: UNIT, position: [-HALF, 0, -HALF] }));
const emptyMesh = () => ({ positions: [], normals: [], uvs: [], colors: [], indices: [] });
const blocks = new Mesh(new Geometry(emptyMesh()), { map: blockSkin, rough: 0.42, rim: 0.12 });
model.add(blocks);
const ghosts = [0, 1].map(() => {
  const ghost = new Mesh(box(1.04, 1.04, 1.04), { opacity: 0.45, casts: false, unlit: true }, { visible: false, order: 5 });
  ghost.isPickable = false;
  model.add(ghost);
  return ghost;
});

const cellsNow = () => draft ?? store.cells;
function redraw() {
  needsMesh = false;
  Object.assign(blocks.geometry, faces(cellsNow(), COLORS));
  blocks.geometry.touch();
}

// --- Building ------------------------------------------------------------------------------------

const rayAt = ({ x, y }) => {
  const { origin, direction } = stage.ray(x, y);
  const size = Math.hypot(...direction);
  return { origin: [(origin[0] + HALF) / UNIT, origin[1] / UNIT, (origin[2] + HALF) / UNIT], direction: scale(direction, 1 / size) };
};
const hitAt = (point, cells = cellsNow()) => {
  const { origin, direction } = rayAt(point);
  return march(cells, origin, direction);
};

/** The cells a brush covers, spread along the side that was touched. */
function brushAt(cell, axis) {
  const [u, v] = [0, 1, 2].filter((one) => one !== axis);
  const low = -Math.floor((brush - 1) / 2);
  const list = [];
  for (let i = 0; i < brush; i++) for (let j = 0; j < brush; j++) {
    const next = [...cell];
    next[u] += low + i;
    next[v] += low + j;
    list.push(next);
  }
  return list;
}

let lastSound = 0;
function sound(name) {
  const now = performance.now();
  if (now - lastSound < 60) return;
  lastSound = now;
  audio.play(name, Math.floor(Math.random() * 5));
}

/** Changes cells in the draft. Returns how many really changed. */
function change(cells, list, what) {
  let count = 0;
  const set = (x, y, z) => {
    if (!isInside(x, y, z)) return;
    const old = cells[at(x, y, z)];
    const next = what === 'carve' ? 0 : color;
    if (old === next || (what === 'build' ? old !== 0 : old === 0)) return;
    cells[at(x, y, z)] = next;
    count++;
  };
  for (const [x, y, z] of list) {
    set(x, y, z);
    const before = count;
    if (isMirrored) set(mirrorOf(x), y, z);
    if (what === 'build') used.mirrored += count - before;
  }
  if (count > 0) {
    needsMesh = true;
    sound({ build: 'place', paint: 'paint', carve: 'remove' }[what]);
    if (what === 'build') used.placed += count;
    if (what === 'carve') used.carved += count;
    else used.colors.add(color);
  }
  return count;
}

function commit(what) {
  const next = draft;
  draft = null;
  store.push(next);
  needsMesh = true;
  lab.signal(what, cellsNow());
}

/** Tools that act on one block and are done. */
function useOnce({ cell, color: found }) {
  if (!found) return;
  if (tool === 'pick') {
    chooseColor(found);
    chooseTool(lastPainter);
    audio.play('select');
    return;
  }
  let next = fill(store.cells, cell, color);
  if (isMirrored) next = fill(next, [mirrorOf(cell[0]), cell[1], cell[2]], color);
  used.colors.add(color);
  draft = next;
  audio.play('splash');
  commit('paint');
}

stage.onGrab = (point) => {
  isKeyboard = false;
  if (tool === 'turn') return null;
  const hit = hitAt(point);
  // The background, and the bare board for tools that need a block, turn the view.
  if (!hit || (tool !== 'build' && !hit.color)) return null;
  hideGhosts();
  if (tool === 'fill' || tool === 'pick') {
    return { isExclusive: true, end: () => useOnce(hit), cancel: () => {} };
  }
  const what = tool;
  const axis = hit.normal.findIndex((part) => part !== 0);
  const level = hit.cell[axis] + (what === 'build' ? hit.normal[axis] : 0);
  if (level < 0 || level >= SIZE) {
    lab.toast('That’s as far as the blocks can go!');
    return null;
  }
  // A stroke stays in the layer where it began, so a row never climbs towards you.
  const surface = hit.cell[axis] + (hit.normal[axis] > 0 ? 1 : 0);
  const original = store.cells;
  draft = original.slice();
  let last = point;
  const touch = (spot) => {
    if (what === 'paint') {
      const next = hitAt(spot, original);
      if (next?.color) change(draft, brushAt(next.cell, next.normal.findIndex((part) => part !== 0)), what);
      return;
    }
    const { origin, direction } = rayAt(spot);
    const t = (surface - origin[axis]) / direction[axis];
    if (!Number.isFinite(t) || t <= 0) return;
    const cell = origin.map((value, i) => Math.floor(value + direction[i] * t));
    cell[axis] = level;
    if (isInside(...cell)) change(draft, brushAt(cell, axis), what);
  };
  touch(point);
  return {
    isExclusive: true,
    move: (next) => {
      const steps = Math.ceil(Math.hypot(next.x - last.x, next.y - last.y) / 5);
      for (let i = 1; i <= steps; i++) touch({ x: mix(last.x, next.x, i / steps), y: mix(last.y, next.y, i / steps) });
      last = next;
    },
    end: () => commit(what),
    cancel: () => {
      draft = null;
      needsMesh = true;
    },
  };
};

// --- Showing where the next block goes ------------------------------------------------------------------

function hideGhosts() {
  for (const ghost of ghosts) ghost.visible = false;
}
function showGhost(cell) {
  const list = isMirrored && mirrorOf(cell[0]) !== cell[0] ? [cell, [mirrorOf(cell[0]), cell[1], cell[2]]] : [cell];
  ghosts.forEach((ghost, i) => {
    ghost.visible = i < list.length && isInside(...cell);
    if (!ghost.visible) return;
    ghost.position = list[i].map((value) => value + 0.5);
    ghost.material.color = tool === 'carve' ? rgb('#ff5148') : lerp3(COLORS[color], [1, 1, 1], 0.25);
  });
}
stage.onHover = (point) => {
  if (isKeyboard || draft) return;
  const hit = tool === 'turn' ? null : hitAt(point);
  if (!hit || (tool !== 'build' && !hit.color)) return hideGhosts();
  return showGhost(tool === 'build' ? hit.cell.map((value, i) => value + hit.normal[i]) : hit.cell);
};

// --- Building with the keyboard ----------------------------------------------------------------------------

let isKeyboard = false;
const cursor = [12, 0, 12];
stage.onKey = (event) => {
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const number = TOOLS[Number(event.key) - 1];
  if (number) {
    chooseTool(number[0]);
    event.preventDefault();
    return true;
  }
  if (event.shiftKey || tool === 'turn') return false;
  if (moves[event.key]) {
    // “Up” is always away from you, whichever way the board is turned.
    const quarter = Math.round(stage.camera.yaw / (Math.PI / 2)) * (Math.PI / 2);
    const [right, forward] = moves[event.key];
    cursor[0] = clamp(cursor[0] + Math.round(Math.cos(quarter) * right + Math.sin(quarter) * forward), 0, SIZE - 1);
    cursor[2] = clamp(cursor[2] + Math.round(-Math.sin(quarter) * right + Math.cos(quarter) * forward), 0, SIZE - 1);
  } else if (event.key === 'PageUp' || event.key === 'w') cursor[1] = Math.min(SIZE - 1, cursor[1] + 1);
  else if (event.key === 'PageDown' || event.key === 's') cursor[1] = Math.max(0, cursor[1] - 1);
  else if (event.key === 'Enter' || event.key === ' ') {
    const found = get(store.cells, ...cursor);
    if (tool === 'fill' || tool === 'pick') useOnce({ cell: [...cursor], color: found });
    else {
      draft = store.cells.slice();
      if (change(draft, brushAt(cursor, 1), tool) > 0) commit(tool);
      else draft = null;
    }
  } else return false;
  event.preventDefault();
  isKeyboard = true;
  showGhost(cursor);
  return true;
};
addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase();
  if (key === 'z') step(event.shiftKey ? 'redo' : 'undo');
  else if (key === 'y') step('redo');
  else if (key === 's') void saveNow();
  else return;
  event.preventDefault();
});

// --- Saving and opening ----------------------------------------------------------------------------------------

const noteOf = () => (store.isDirty ? 'Keep this page open, and your last changes will be saved when you are back.' : 'Your sculpture is saved.');
const saveText = el('span', { class: 'save-text', role: 'status' });
const titleInput = el('input', { class: 'title-input', 'aria-label': 'Name of your sculpture', maxlength: 80, value: DEFAULT_TITLE, oninput: () => store.rename(titleInput.value) });
const undoButton = button('', () => step('undo'), { icon: 'undo', 'aria-label': 'Undo', title: 'Undo' });
const redoButton = button('', () => step('redo'), { icon: 'redo', 'aria-label': 'Redo', title: 'Redo' });
const pinButton = button('Pin to Fridge', () => void togglePin());

function step(direction) {
  if (draft || !store.step(direction)) return;
  audio.play('snap');
  needsMesh = true;
}

/** Looks at the whole sculpture from the front corner, whatever the child is looking at right now. */
function portrait(width, height, isKept) {
  const { camera } = stage;
  const keep = {};
  for (const key of ['flight', 'follow', 'target', 'yaw', 'pitch', 'distance', 'spin', 'shift']) keep[key] = camera[key];
  const shown = ghosts.map((ghost) => ghost.visible);
  const goal = { ...camera.goal };
  hideGhosts();
  mirrorLine.visible = false;
  redraw();
  if (!isKept) {
    const [low, high] = boundsOf(cellsNow()) ?? [[8, 0, 8], [16, 6, 16]];
    const middle = low.map((value, i) => ((value + high[i]) / 2) * UNIT - (i === 1 ? 0 : HALF));
    const reach = (Math.hypot(...high.map((value, i) => value - low[i])) * UNIT) / 2;
    Object.assign(camera, { target: middle, yaw: 0.6, pitch: 0.42, distance: Math.max(2.2, (reach / Math.sin(camera.fieldOfView / 2)) * 0.92) });
  }
  Object.assign(camera, { flight: null, follow: null, shift: [0, 0], spin: 0 });
  isPortrait = true;
  try {
    return stage.snapshot(width, height);
  } finally {
    Object.assign(camera, keep, { goal });
    isPortrait = false;
    ghosts.forEach((ghost, i) => (ghost.visible = shown[i]));
    mirrorLine.visible = isMirrored;
    stage.draw();
  }
}

store = new SculptureStore({
  picture: () => portrait(480, 360, false).toDataURL('image/png'),
  onStatus: (text, tone = '') => {
    saveText.textContent = text;
    saveText.dataset.tone = tone;
  },
  onChange: () => {
    const { doc } = store;
    undoButton.disabled = doc.history.past.length === 0;
    redoButton.disabled = doc.history.future.length === 0;
    if (document.activeElement !== titleInput) titleInput.value = doc.title;
    pinButton.setAttribute('aria-pressed', String(doc.isPinned));
    pinButton.querySelector('span').textContent = doc.isPinned ? 'On the Fridge' : 'Pin to Fridge';
    blockCount.textContent = `${countOf(store.cells)} blocks`;
  },
  onSignedOut: () => lab.showRest('signed_out', store.isDirty ? 'Your last changes are not saved. Sign in on another tab, then come back to this one.' : 'Your sculpture is saved.'),
});
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'hidden') return void store.save();
  if (await store.comeBack()) {
    lab.showRest('active');
    lab.session.connect();
  }
  return undefined;
});
addEventListener('pagehide', () => void store.save());

async function saveNow() {
  if (countOf(store.cells) === 0 && store.doc.id === null) lab.toast('Build something first, then save it!');
  else if (await store.save()) {
    audio.play('success');
    lab.toast('Saved! Find it under “My work”.');
  }
}

async function togglePin() {
  try {
    const isPinned = await store.togglePin();
    lab.toast(isPinned === null ? 'Build something first, then pin it.' : isPinned ? 'It’s on The Family Fridge!' : 'Taken off The Family Fridge.');
  } catch (error) {
    lab.toast(error.message);
  }
}

/** A dialog that removes itself when it closes. */
function openDialog(heading, ...content) {
  const dialog = el('dialog', { 'aria-label': heading, onclose: () => dialog.remove() },
    el('div', { class: 'dialog-head' }, el('h2', {}, heading), button('', () => dialog.close(), { icon: 'close', 'aria-label': 'Close' })), content);
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
function ask(question, yes) {
  return new Promise((resolve) => {
    let answer = false;
    const dialog = openDialog(question, el('div', { class: 'chips' },
      button(yes, () => {
        answer = true;
        dialog.close();
      }, { class: 'chip primary' }),
      button('Go back', () => dialog.close())));
    dialog.addEventListener('close', () => resolve(answer));
  });
}

/** Runs one change of sculpture at a time, and only once the current one is safe. */
let isOpening = false;
async function replaceWith(action) {
  if (isOpening) return;
  isOpening = true;
  try {
    if ((await store.save()) || (await ask('This isn’t saved yet. Leave it behind?', 'Leave it'))) {
      await action();
      needsMesh = true;
      stage.camera.goHome(0.8);
      audio.play('whoosh');
    }
  } catch (error) {
    if (error.status === 401) store.signedOut();
    else lab.toast(error.status === undefined ? 'That could not be opened.' : error.message);
  } finally {
    isOpening = false;
  }
}

function openNew() {
  const start = (title, make) => {
    dialog.close();
    void replaceWith(() => {
      store.startNew(make?.());
      if (title) store.doc.title = title;
      store.onChange();
    });
  };
  const dialog = openDialog('Start a new sculpture',
    el('div', { class: 'starters' },
      el('button', { type: 'button', class: 'starter', onclick: () => start() }, el('span', { 'aria-hidden': 'true' }, '⬜'), 'Empty board'),
      STARTERS.map(({ name, mark, make }) => el('button', { type: 'button', class: 'starter', onclick: () => start(`My ${name.toLowerCase()}`, make) }, el('span', { 'aria-hidden': 'true' }, mark), name))));
}

async function openWork() {
  const list = el('ul', { class: 'gallery' });
  const note = el('p', { role: 'status' }, 'Looking for your sculptures…');
  const dialog = openDialog('My work', note, list);
  try {
    await store.save();
    const count = await store.list((creation) => {
      const item = el('li', {},
        el('button', {
          type: 'button', class: 'work',
          onclick: () => {
            dialog.close();
            void replaceWith(() => store.open(creation.id));
          },
        },
        creation.thumbnailUrl ? el('img', { src: `${creation.thumbnailUrl}?v=${Date.parse(creation.updatedAt)}`, alt: '', loading: 'lazy' }) : el('span', { class: 'no-picture', 'aria-hidden': 'true' }, '🧊'),
        el('strong', {}, creation.title)),
        button('Delete', async () => {
          if (!(await ask(`Delete “${creation.title}” forever?`, 'Delete it'))) return;
          try {
            await store.remove(creation.id);
            item.remove();
            needsMesh = true;
          } catch (error) {
            lab.toast(error.message);
          }
        }, { class: 'chip quiet', 'aria-label': `Delete ${creation.title}` }));
      list.append(item);
      note.hidden = true;
    });
    if (count === 0) note.textContent = 'Nothing here yet. Your first sculpture will be!';
  } catch (error) {
    note.textContent = error.message;
  }
}

/** Downloads only get a button where the page is allowed to start one. */
async function mayDownload() {
  try {
    const { headers } = await fetch('../shared/lab3d.css', { method: 'HEAD', credentials: 'same-origin' });
    const sandbox = /(?:^|;)\s*sandbox([^;]*)/i.exec(headers.get('content-security-policy') ?? '');
    return !sandbox || sandbox[1].split(/\s+/).includes('allow-downloads');
  } catch {
    return false;
  }
}
async function takePhoto() {
  audio.play('snap');
  const title = store.doc.title.trim() || DEFAULT_TITLE;
  const url = portrait(1600, 1200, true).toDataURL('image/png');
  const name = `${title.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'sculpture'}.png`;
  const canDownload = await mayDownload();
  openDialog('Your photo is ready',
    el('img', { class: 'photo', src: url, alt: title }),
    canDownload
      ? el('a', { class: 'chip primary', href: url, download: name }, 'Download the photo')
      : el('p', {}, 'Press and hold the photo, or right-click it, then choose “Save image”.'));
  lab.signal('photo', light);
}

// --- Panel -------------------------------------------------------------------------------------------------------------

let lastPainter = 'build';
const toolButtons = TOOLS.map(([id, name, mark], i) => el('button', { type: 'button', class: 'chip tool', title: `${name} (${i + 1})`, onclick: () => chooseTool(id) }, drawing(mark), el('span', {}, name)));
function chooseTool(id) {
  tool = id;
  if (id === 'build' || id === 'paint' || id === 'fill') lastPainter = id;
  toolButtons.forEach((one, i) => one.setAttribute('aria-pressed', String(TOOLS[i][0] === id)));
  if (isKeyboard) showGhost(cursor);
  else hideGhosts();
  if (id !== 'turn') stage.canvas.style.cursor = 'crosshair';
  else stage.canvas.style.cursor = '';
}
const swatches = PALETTE.map(([value, name], i) => el('button', {
  type: 'button', class: 'swatch', 'aria-label': name, title: name, style: `--color:${value}`,
  onclick: () => {
    chooseColor(i + 1);
    if (!['build', 'paint', 'fill'].includes(tool)) chooseTool(lastPainter);
    audio.play('tap');
  },
}));
function chooseColor(next) {
  color = next;
  swatches.forEach((one, i) => one.setAttribute('aria-pressed', String(i + 1 === next)));
}
const mirrorButton = button('Mirror', () => {
  isMirrored = !isMirrored;
  mirrorLine.visible = isMirrored;
  mirrorButton.setAttribute('aria-pressed', String(isMirrored));
  audio.play('select');
}, { 'aria-pressed': 'false' });
mirrorButton.prepend(drawing('<path d="M12 3v18" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5"/><path d="M9.5 7v10H3z" fill="currentColor"/><path d="M14.5 7v10H21z" fill="currentColor" opacity=".45"/>'));
const spinButton = lab.tools.querySelector('[aria-label="Turn by itself"]');
const turntableButton = button('Turntable', () => spinButton.click(), { icon: 'spin', 'aria-pressed': 'false' });
new MutationObserver(() => turntableButton.setAttribute('aria-pressed', spinButton.getAttribute('aria-pressed'))).observe(spinButton, { attributes: true });

let light = 'day';
function setLight(name) {
  light = name;
  const { sky, light: lamp, table: top, board: tint } = LIGHTS[name];
  stage.setWorld({ sky, light: lamp, fog: { color: sky.middle, density: 0.02 } });
  table.material.color = rgb(top);
  board.material.color = rgb(tint);
  frame.material.color = rgb(tint);
}

const blockCount = el('span', { class: 'note' }, '0 blocks');
const colorSection = lab.section('Colors', el('div', { class: 'swatches', role: 'group', 'aria-label': 'Colors' }, swatches));
lab.panel.prepend(colorSection);
lab.section('Tools',
  el('div', { class: 'chips' }, mirrorButton, turntableButton),
  choices('Brush', [[1, '1 block'], [2, '2 × 2'], [3, '3 × 3']], 1, (next) => (brush = next), 'even').element);
lab.section('Light', choices('Light', [['day', 'Day', '☀️'], ['sunset', 'Sunset', '🌇'], ['studio', 'Studio', '💡']], 'day', (name) => {
  setLight(name);
  audio.play('select');
}, 'even stacked').element);
lab.section('My sculpture',
  el('div', { class: 'title-row' }, titleInput, blockCount),
  el('div', { class: 'chips even' },
    button('New', openNew, { icon: 'plus' }), button('My work', () => void openWork()), button('Save', () => void saveNow(), { class: 'chip primary' }), button('Photo', () => void takePhoto()), pinButton),
  el('p', { class: 'note' }, 'Keyboard: arrows move, W and S go up and down, Space builds, 1 to 6 change tools.'));
lab.view.append(
  el('div', { class: 'lab-dock tool-dock', role: 'toolbar', 'aria-label': 'Tools' }, toolButtons),
  el('div', { class: 'undo-dock', role: 'toolbar', 'aria-label': 'Undo and redo' }, undoButton, redoButton, saveText));

stage.onFrame(() => {
  if (needsMesh && !isPortrait) redraw();
});
stage.onRenderer = () => chooseTool(tool);

setLight('day');
chooseColor(color);
chooseTool('build');
store.onChange();
const wanted = new URLSearchParams(location.search).get('id');
if (wanted) void replaceWith(() => store.open(wanted));
else store.startNew(STARTERS[0].make());
lab.begin();
