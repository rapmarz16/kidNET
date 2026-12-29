import { api, byId, drawing, el, openDialog, pressOnly, socketUrl, startExplore, toast } from '../shared/kidnet-explore.js';
import { MISSING, STICKERS } from './stickers.js';

const DOOR = { width: 1000, height: 640 };
/** Below this the words are too small to read, so the door scrolls instead. */
const MIN_SCALE = 0.62;
const FRAME_BORDER = 4;
const DRAG_THRESHOLD = 6;
const MOVE_INTERVAL_MS = 160;
const RECONNECT_MS = 2000;
const CLOSED = 4401;
const COLORS = ['yellow', 'pink', 'white', 'orange', 'red', 'green', 'blue', 'purple'];
const WORD_GROUPS = [
  ['blue', ['I', 'you', 'we', 'my', 'our', 'the', 'a', 'and', 'is', 'are', 'with', 'to', 'in']],
  ['red', ['love', 'eat', 'sing', 'jump', 'dream', 'hug', 'find', 'make', 'laugh', 'dance']],
  ['green', ['family', 'cat', 'dog', 'moon', 'pizza', 'dinosaur', 'garden', 'robot', 'pancake', 'ocean', 'friend']],
  ['orange', ['happy', 'silly', 'tiny', 'giant', 'sleepy', 'brave', 'sparkly', 'wobbly', 'hungry']],
  ['white', ['!', '?', 'please', 'thank you', 'good morning', 'good night', 'happy birthday']],
];
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'];

const door = byId('door');
const tools = byId('tools');
const status = byId('status');
/** What is on the door, by id: `{ item, node }`. */
const placed = new Map();
/** How many of our own moves have not come back yet. Until they do, echoes would drag items backwards. */
const echoes = new Map();
let socket;
let scale = 1;
let chosenId = null;
let heldId = null;
let trayDragActive = false;
let myProfileId = null;

// --- The door ------------------------------------------------------------------------

function fitDoor() {
  const frame = byId('door-scroll');
  const room = frame.parentElement.clientWidth - 2 * FRAME_BORDER - 24;
  scale = Math.max(MIN_SCALE, Math.min(room / DOOR.width, (innerHeight * 0.66) / DOOR.height));
  byId('door-size').style.cssText = `width:${DOOR.width * scale}px;height:${DOOR.height * scale}px`;
  door.style.transform = `scale(${scale})`;
}

/** Positions are the item's centre, so turning it does not move it. */
function place({ node, item }) {
  node.style.transform = `translate(${item.posX}px, ${item.posY}px) translate(-50%, -50%) rotate(${item.rotationDeg}deg)`;
  node.style.zIndex = item.zIndex;
}

function describe({ kind, payload }) {
  if (kind === 'magnet_word') return `Word: ${payload.text}`;
  if (kind === 'sticker') return `Sticker: ${STICKERS[payload.stickerKey]?.[0] ?? 'surprise'}`;
  const by = payload.authorName ? ` by ${payload.authorName}` : '';
  return kind === 'note' ? `Note${by}: ${payload.text}` : `Masterpiece${by}: ${payload.title ?? 'Untitled'}`;
}

function picture(creationId) {
  const image = el('img', { src: `/api/creations/${encodeURIComponent(creationId)}/thumbnail`, alt: '', draggable: 'false' });
  image.addEventListener('error', () => image.replaceWith(drawing(MISSING, '0 0 100 100')), { once: true });
  return image;
}

function contentsOf({ kind, payload }) {
  const by = payload.authorName ? el('span', { class: 'by' }, `from ${payload.authorName}`) : null;
  if (kind === 'sticker') return [drawing(STICKERS[payload.stickerKey]?.[1] ?? MISSING, '0 0 100 100')];
  if (kind === 'creation_pin') return [picture(payload.creationId), el('strong', {}, payload.title ?? 'Untitled'), by];
  return kind === 'note' ? [payload.text, by] : [payload.text];
}

const CLASS_OF = { magnet_word: 'magnet', sticker: 'sticker', note: 'note', creation_pin: 'pin' };

function upsert(item) {
  let entry = placed.get(item.id);
  if (!entry) {
    const node = el('div', { class: `item ${CLASS_OF[item.kind]}`, role: 'button', tabindex: '0' });
    entry = { node, item, shown: '' };
    placed.set(item.id, entry);
    door.append(node);
    listen(entry);
  }
  const waiting = Math.max(0, (echoes.get(item.id) ?? 0) - 1);
  if (waiting > 0) echoes.set(item.id, waiting);
  else echoes.delete(item.id);
  const { posX, posY, rotationDeg, zIndex } = entry.item;
  const keepPlace = heldId === item.id || waiting > 0;
  entry.item = keepPlace ? { ...item, posX, posY, rotationDeg, zIndex } : item;

  // Only rebuild what changed, or a dragged picture would load again at every step.
  const shown = JSON.stringify(item.payload);
  if (entry.shown !== shown) {
    entry.shown = shown;
    entry.node.dataset.color = item.payload.color ?? '';
    entry.node.setAttribute('aria-label', describe(item));
    entry.node.replaceChildren(...contentsOf(item).filter(Boolean));
  }
  place(entry);
  byId('empty').hidden = true;
}

function takeDown(id) {
  placed.get(id)?.node.remove();
  placed.delete(id);
  echoes.delete(id);
  if (heldId === id) heldId = null;
  if (chosenId === id) choose(null);
  byId('empty').hidden = placed.size > 0;
}

// --- Talking to the server -----------------------------------------------------------

function send(message) {
  if (socket?.readyState !== WebSocket.OPEN) {
    toast('The fridge is catching up. Try again in a moment.');
    return false;
  }
  socket.send(JSON.stringify(message));
  return true;
}

function sendMove({ id, posX, posY, rotationDeg, zIndex }) {
  if (send({ type: 'move', id, posX, posY, rotationDeg, zIndex })) echoes.set(id, (echoes.get(id) ?? 0) + 1);
}

const topmost = () => Math.max(0, ...[...placed.values()].map(({ item }) => item.zIndex));

function add(kind, payload, at = null) {
  const spread = (size) => size * (0.25 + Math.random() * 0.5);
  send({
    type: 'add',
    kind,
    payload,
    posX: at ? within(at.posX, DOOR.width) : Math.round(spread(DOOR.width)),
    posY: at ? within(at.posY, DOOR.height) : Math.round(spread(DOOR.height)),
    rotationDeg: Math.round(Math.random() * 12 - 6),
    zIndex: topmost() + 1,
  });
}

function connect() {
  socket = new WebSocket(socketUrl('/ws/fridge'));
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'snapshot') {
      echoes.clear();
      const ids = new Set(message.items.map(({ id }) => id));
      for (const id of [...placed.keys()]) if (!ids.has(id)) takeDown(id);
      message.items.forEach(upsert);
      byId('empty').hidden = placed.size > 0;
      status.textContent = 'Everyone at home sees this fridge';
    } else if (message.type === 'upsert') {
      upsert(message.item);
    } else if (message.type === 'delete') {
      takeDown(message.id);
    } else if (message.type === 'error') {
      echoes.clear();
      toast(message.error.message);
    }
  });
  socket.addEventListener('close', ({ code }) => {
    if (code === CLOSED) {
      status.textContent = 'The fridge is closed right now';
      return;
    }
    status.textContent = 'Looking for the fridge…';
    setTimeout(connect, RECONNECT_MS);
  });
}

// --- Moving things -------------------------------------------------------------------

const within = (value, max) => Math.round(Math.min(max, Math.max(0, value)) * 10) / 10;

function change(entry, changes) {
  Object.assign(entry.item, changes);
  entry.item.posX = within(entry.item.posX, DOOR.width);
  entry.item.posY = within(entry.item.posY, DOOR.height);
  place(entry);
  sendMove(entry.item);
}

function listen(entry) {
  const { node } = entry;
  let drag = null;

  node.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || heldId !== null) return;
    node.setPointerCapture(event.pointerId);
    heldId = entry.item.id;
    const { posX, posY } = entry.item;
    drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, posX, posY, sentAt: 0, moved: false };
    node.classList.add('is-held');
    choose(entry.item.id);
  });
  node.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      entry.item.zIndex = topmost() + 1;
    }
    entry.item.posX = within(drag.posX + dx / scale, DOOR.width);
    entry.item.posY = within(drag.posY + dy / scale, DOOR.height);
    place(entry);
    if (event.timeStamp - drag.sentAt >= MOVE_INTERVAL_MS) {
      drag.sentAt = event.timeStamp;
      sendMove(entry.item);
    }
  });
  const drop = (event) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const { moved } = drag;
    drag = null;
    heldId = null;
    node.classList.remove('is-held');
    if (moved && placed.has(entry.item.id)) sendMove(entry.item);
  };
  node.addEventListener('pointerup', drop);
  node.addEventListener('pointercancel', drop);
  node.addEventListener('focus', () => choose(entry.item.id));
  node.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 40 : 10;
    const { posX, posY, rotationDeg } = entry.item;
    const keys = {
      ArrowLeft: () => change(entry, { posX: posX - step }),
      ArrowRight: () => change(entry, { posX: posX + step }),
      ArrowUp: () => change(entry, { posY: posY - step }),
      ArrowDown: () => change(entry, { posY: posY + step }),
      r: () => change(entry, { rotationDeg: turned(rotationDeg, 15) }),
      Delete: () => send({ type: 'delete', id: entry.item.id }),
      Backspace: () => send({ type: 'delete', id: entry.item.id }),
      Escape: () => choose(null),
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });
}

const turned = (from, by) => ((((from + by + 180) % 360) + 360) % 360) - 180;

function choose(id) {
  placed.get(chosenId)?.node.classList.remove('is-chosen');
  chosenId = id;
  const entry = placed.get(id);
  tools.hidden = !entry;
  if (!entry) return;
  entry.node.classList.add('is-chosen');
  const { kind, authorProfileId } = entry.item;
  const tool = (label, onclick, className = 'chip') => el('button', { type: 'button', class: className, onclick }, label);
  const rotate = (by) => () => change(entry, { rotationDeg: turned(entry.item.rotationDeg, by) });
  const canEdit = kind === 'note' && myProfileId !== null && authorProfileId === myProfileId;
  tools.replaceChildren(
    tool('↺ Turn', rotate(-15)),
    tool('↻ Turn', rotate(15)),
    tool('Bring to front', () => change(entry, { zIndex: topmost() + 1 })),
    canEdit ? tool('Change words', () => writeNote(entry.item)) : '',
    tool('Take down', () => send({ type: 'delete', id: entry.item.id }), 'chip danger'),
  );
}

/** Straightens everything, and lines the words up in rows from the top. */
function tidy() {
  const gap = 12;
  const row = 56;
  let x = 40;
  let y = 40;
  const moved = (entry, changes) => {
    const before = JSON.stringify(entry.item);
    if (JSON.stringify({ ...entry.item, ...changes }) !== before) change(entry, changes);
  };
  for (const entry of placed.values()) {
    if (entry.item.kind !== 'magnet_word') {
      moved(entry, { rotationDeg: 0 });
      continue;
    }
    const width = entry.node.offsetWidth;
    if (x + width > DOOR.width - 20) {
      x = 40;
      y = y + row > DOOR.height - 20 ? 40 : y + row;
    }
    moved(entry, { posX: Math.round(x + width / 2), posY: y, rotationDeg: 0 });
    x += width + gap;
  }
}

// --- The drawer ----------------------------------------------------------------------

function writeNote(existing, at = null) {
  let color = existing?.payload.color ?? 'yellow';
  const words = el('textarea', { id: 'note-words', maxlength: '240', rows: '5' });
  words.value = existing?.payload.text ?? '';
  const error = el('p', { class: 'form-error', role: 'alert' });
  const swatches = COLORS.map((name) =>
    el('button', {
      type: 'button',
      class: 'swatch',
      'data-color': name,
      'aria-label': name,
      'aria-pressed': String(name === color),
      onclick: ({ currentTarget }) => {
        color = name;
        pressOnly(swatches, currentTarget);
      },
    }),
  );
  const save = () => {
    const text = words.value.trim();
    if (!text) {
      error.textContent = 'Write something first.';
      words.focus();
      return;
    }
    if (existing) {
      if (!send({ type: 'edit', id: existing.id, payload: { text, color } })) return;
    } else add('note', { text, color }, at);
    close();
  };
  const close = openDialog(
    existing ? 'Change your note' : 'Write a note',
    el('label', { class: 'field' }, 'Your note', words),
    el('div', { class: 'swatches', role: 'group', 'aria-label': 'Paper colour' }, ...swatches),
    error,
    el('div', { class: 'form-actions' }, el('button', { type: 'button', class: 'kn-button', onclick: save }, existing ? 'Save note' : 'Stick it up')),
  );
  words.focus();
}

function doorPoint(clientX, clientY) {
  const frameRect = byId('door-scroll').getBoundingClientRect();
  const doorRect = door.getBoundingClientRect();
  if (
    clientX < frameRect.left || clientX > frameRect.right ||
    clientY < frameRect.top || clientY > frameRect.bottom ||
    doorRect.width <= 0 || doorRect.height <= 0
  ) {
    return null;
  }
  return {
    posX: within(((clientX - doorRect.left) / doorRect.width) * DOOR.width, DOOR.width),
    posY: within(((clientY - doorRect.top) / doorRect.height) * DOOR.height, DOOR.height),
  };
}

function makeGhost(previewNode) {
  return el('div', { class: 'drag-ghost', 'aria-hidden': 'true' }, previewNode);
}

/** Lets a drawer button be either clicked to add or dragged straight onto the fridge door. */
function draggablePick(button, { preview, onDrop, onClick }) {
  let skipClick = false;
  button.classList.add('tray-pick');
  button.setAttribute('draggable', 'false');
  button.addEventListener('dragstart', (event) => event.preventDefault());
  button.addEventListener('click', (event) => {
    if (skipClick) {
      skipClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick();
  });
  button.addEventListener('pointerdown', (startEvent) => {
    if (startEvent.button !== 0 || heldId !== null || trayDragActive) return;
    const { pointerId, clientX: startX, clientY: startY } = startEvent;
    const doorScroll = byId('door-scroll');
    let dragging = false;
    let finished = false;
    let ghost = null;

    const placeGhost = (x, y) => {
      ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
    };

    const onMove = (event) => {
      if (event.pointerId !== pointerId) return;
      if (!dragging) {
        if (Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_THRESHOLD) return;
        dragging = true;
        trayDragActive = true;
        skipClick = true;
        button.classList.add('is-dragging');
        document.body.classList.add('is-dragging-tray');
        doorScroll.classList.add('is-drop-ready');
        ghost = makeGhost(preview());
        document.body.append(ghost);
        try {
          button.setPointerCapture(pointerId);
        } catch {
          // Pointer capture may fail on synthetic events; window listeners still finish the drag.
        }
      }
      placeGhost(event.clientX, event.clientY);
      doorScroll.classList.toggle('is-drop-over', Boolean(doorPoint(event.clientX, event.clientY)));
      if (event.clientY < 56) scrollBy(0, -12);
    };

    const finish = (event, cancelled) => {
      if (finished) return;
      if (!cancelled && event.pointerId !== pointerId) return;
      finished = true;
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('keydown', onKeyDown);
      try {
        button.releasePointerCapture(pointerId);
      } catch {
        // Ignore if capture was never acquired or already released.
      }
      if (!dragging) return;
      ghost?.remove();
      ghost = null;
      button.classList.remove('is-dragging');
      document.body.classList.remove('is-dragging-tray');
      doorScroll.classList.remove('is-drop-ready', 'is-drop-over');
      trayDragActive = false;
      setTimeout(() => {
        skipClick = false;
      }, 0);
      if (!cancelled) {
        const at = doorPoint(event.clientX, event.clientY);
        if (at) onDrop(at);
      }
    };

    const onUp = (event) => finish(event, false);
    const onCancel = (event) => finish(event, true);
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      finish(event, true);
    };

    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    addEventListener('keydown', onKeyDown);
  });
  return button;
}

const wordTile = (text, color) =>
  draggablePick(el('button', { type: 'button', class: 'magnet', 'data-color': color }, text), {
    preview: () => el('div', { class: 'item magnet', 'data-color': color }, text),
    onClick: () => add('magnet_word', { text, color }),
    onDrop: (at) => add('magnet_word', { text, color }, at),
  });

async function showCreations(tray) {
  tray.replaceChildren(el('p', {}, 'Looking for your masterpieces…'));
  // The Create Wing may not be installed, or this child may not have made anything yet.
  const creations = (await api('/api/creations').catch(() => null))?.creations ?? [];
  if (tray.dataset.tab !== 'Masterpieces') return;
  if (creations.length === 0) {
    tray.replaceChildren(
      el('p', {}, 'Nothing to pin yet. Make a picture in the Create Wing, then come back!'),
      el('a', { class: 'chip', href: '/wing/create' }, 'Go to the Create Wing'),
    );
    return;
  }
  tray.replaceChildren(
    ...creations.map(({ id, title }) =>
      draggablePick(el('button', { type: 'button', class: 'creation-pick' }, picture(id), title), {
        preview: () => el('div', { class: 'item pin' }, picture(id), el('strong', {}, title)),
        onClick: () => add('creation_pin', { creationId: id }),
        onDrop: (at) => add('creation_pin', { creationId: id }, at),
      }),
    ),
  );
}

const TABS = {
  Words: (tray) =>
    tray.replaceChildren(
      ...WORD_GROUPS.map(([color, words]) => el('div', { class: 'tray-group' }, ...words.map((word) => wordTile(word, color)))),
    ),
  Letters: (tray) =>
    tray.replaceChildren(...LETTERS.map((letter, i) => wordTile(letter, ['red', 'yellow', 'green', 'blue', 'pink'][i % 5]))),
  Stickers: (tray) =>
    tray.replaceChildren(
      ...Object.entries(STICKERS).map(([stickerKey, [label, art]]) =>
        draggablePick(
          el('button', { type: 'button', class: 'sticker-pick', 'aria-label': label }, drawing(art, '0 0 100 100')),
          {
            preview: () => el('div', { class: 'item sticker' }, drawing(art, '0 0 100 100')),
            onClick: () => add('sticker', { stickerKey }),
            onDrop: (at) => add('sticker', { stickerKey }, at),
          },
        ),
      ),
    ),
  Notes: (tray) =>
    tray.replaceChildren(
      el('p', {}, 'Leave a message for your family. Your name goes on it.'),
      draggablePick(el('button', { type: 'button', class: 'kn-button' }, 'Write a note'), {
        preview: () => el('div', { class: 'item note', 'data-color': 'yellow' }, 'New note'),
        onClick: () => writeNote(),
        onDrop: (at) => writeNote(null, at),
      }),
    ),
  Masterpieces: showCreations,
};

const tabButtons = Object.entries(TABS).map(([name, fill]) =>
  el(
    'button',
    {
      type: 'button',
      class: 'chip',
      onclick: ({ currentTarget }) => {
        pressOnly(tabButtons, currentTarget);
        const tray = byId('tray');
        tray.dataset.tab = name;
        fill(tray);
      },
    },
    name,
  ),
);
byId('tabs').append(...tabButtons);
tabButtons[0].click();
byId('tidy').addEventListener('click', tidy);
door.addEventListener('pointerdown', (event) => {
  if (event.target === door) choose(null);
});
new ResizeObserver(fitDoor).observe(byId('door-scroll').parentElement);
addEventListener('resize', fitDoor);
fitDoor();

void startExplore({ slug: 'family-fridge', title: 'The Family Fridge' });
void api('/api/session/me').then(
  (me) => { myProfileId = me.profile.id; },
  () => {}, // Without it, only the "Change words" button is missing.
);
connect();
