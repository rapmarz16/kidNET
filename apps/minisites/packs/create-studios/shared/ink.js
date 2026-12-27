import { isSticker } from './stickers.js';

/**
 * Drawings are lists of marks, which stay small and can be undone one by one:
 * - `{ t: 'pen', c: '#rrggbb', w, p: [x, y, x, y, ...] }`
 * - `{ t: 'erase', w, p }`
 * - `{ t: 'stamp', k: stickerKey, s: size, x, y }`
 */
const MIN_STEP = 2.5;
const COLOR = /^#[0-9a-f]{6}$/i;

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** The marks in saved data that can be drawn. Anything damaged is left out. */
export function cleanMarks(marks) {
  if (!Array.isArray(marks)) return [];
  return marks.filter((mark) => {
    if (mark?.t === 'stamp') return isSticker(mark.k) && [mark.s, mark.x, mark.y].every(isNumber);
    if (mark?.t !== 'erase' && !(mark?.t === 'pen' && COLOR.test(mark.c))) return false;
    return isNumber(mark.w) && Array.isArray(mark.p) && mark.p.length >= 2 && mark.p.length % 2 === 0 && mark.p.every(isNumber);
  });
}

/** Numbers held by the marks, which is what decides how big a saved drawing is. */
export const inkSize = (marks) => marks.reduce((sum, mark) => sum + (mark.p?.length ?? 2) + 6, 0);

export function drawMarks(context, marks, stamps) {
  for (const mark of marks) {
    if (mark.t === 'stamp') {
      const image = stamps.get(mark.k);
      if (image) context.drawImage(image, mark.x - mark.s / 2, mark.y - mark.s / 2, mark.s, mark.s);
    } else drawLine(context, mark, mark.p);
  }
}

function drawLine(context, mark, points) {
  context.save();
  context.globalCompositeOperation = mark.t === 'erase' ? 'destination-out' : 'source-over';
  context.strokeStyle = mark.t === 'erase' ? '#000000' : mark.c;
  context.lineWidth = mark.w;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(points[0], points[1]);
  // A dot is a line too short to see. Browsers may skip one with no length at all.
  if (points.length === 2) context.lineTo(points[0] + 0.01, points[1]);
  let i = 2;
  for (; i + 3 < points.length; i += 2) {
    const [x, y, nextX, nextY] = points.slice(i, i + 4);
    context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  }
  if (i + 1 < points.length) context.lineTo(points[i], points[i + 1]);
  context.stroke();
  context.restore();
}

/** Calls back with canvas coordinates while one finger, pen or mouse button is down. */
export function trackPointer(canvas, { start, move, end }) {
  let pointer = null;
  const at = (event) => {
    const box = canvas.getBoundingClientRect();
    return [
      Math.round(((event.clientX - box.left) / box.width) * canvas.width),
      Math.round(((event.clientY - box.top) / box.height) * canvas.height),
    ];
  };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (event) => {
    if (pointer !== null || event.button !== 0) return;
    if (start(...at(event)) === false) return;
    event.preventDefault();
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    const events = event.getCoalescedEvents?.() ?? [];
    for (const step of events.length > 0 ? events : [event]) move(...at(step));
  });
  const finish = (event) => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    end();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
}

/**
 * Turns pointer movement on `canvas` into marks. `tool()` returns the next mark without its position,
 * or `null` when drawing is not possible. `commit(mark)` must record the mark and redraw.
 */
export function inkPad(canvas, { tool, commit, stamps }) {
  const context = canvas.getContext('2d');
  let mark = null;
  trackPointer(canvas, {
    start(x, y) {
      const next = tool();
      if (!next) return false;
      if (next.t === 'stamp') {
        mark = { ...next, x, y };
        drawMarks(context, [mark], stamps);
      } else {
        mark = { ...next, p: [x, y] };
        drawLine(context, mark, mark.p);
      }
    },
    move(x, y) {
      if (!mark.p) return;
      const [lastX, lastY] = mark.p.slice(-2);
      if (Math.hypot(x - lastX, y - lastY) < MIN_STEP) return;
      mark.p.push(x, y);
      drawLine(context, mark, [lastX, lastY, x, y]);
    },
    end() {
      const finished = mark;
      mark = null;
      commit(finished);
    },
  });
}
