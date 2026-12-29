export const SIZES = [16, 32];
const COLOR = /^#[0-9a-f]{6}$/i;

export const blankPixels = (size = 16) => ({ size, cells: Array(size * size).fill(null) });

export const isPixels = (data) =>
  Boolean(data) && !data.app && SIZES.includes(data.size) && Array.isArray(data.cells);

export function restorePixels(data) {
  if (!isPixels(data)) throw new Error('Not a pixel picture');
  const { size, cells } = data;
  return { size, cells: Array.from({ length: size * size }, (_, i) => (COLOR.test(cells[i]) ? cells[i] : null)) };
}

/** Twice as big keeps every pixel as a block of four. Half as big keeps one of each four. */
export function resizePixels({ size, cells }, next) {
  const pick = (at) => Math.floor((at * size) / next);
  return {
    size: next,
    cells: Array.from({ length: next * next }, (_, i) => cells[pick(Math.floor(i / next)) * size + pick(i % next)]),
  };
}

/** Colors a straight line of cells in place, so that a fast finger leaves no gaps. */
export function paintLine(cells, size, [x0, y0], [x1, y1], color) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    if (x >= 0 && y >= 0 && x < size && y < size) cells[y * size + x] = color;
  }
}

/** Colors the area around one cell in place, stopping at other colors. */
export function fillArea(cells, size, [x, y], color) {
  const from = cells[y * size + x];
  if (from === color) return;
  const queue = [[x, y]];
  while (queue.length > 0) {
    const [cx, cy] = queue.pop();
    if (cx < 0 || cy < 0 || cx >= size || cy >= size || cells[cy * size + cx] !== from) continue;
    cells[cy * size + cx] = color;
    queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
}
