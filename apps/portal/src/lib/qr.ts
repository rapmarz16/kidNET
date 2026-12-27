/**
 * QR code generator (ISO/IEC 18004), byte mode with medium error correction. Written for KidNet so
 * that the Wi-Fi code can be drawn with no network and no extra dependency.
 */

/** Error-correction codewords in each block, by version 1–20, level M. */
const ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
/** Number of blocks, by version 1–20, level M. */
const BLOCK_COUNT = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
/** Format bits for level M. */
const LEVEL_M = 0;

export type QrMatrix = readonly (readonly boolean[])[];

export function encodeQr(text: string): QrMatrix {
  const data = new TextEncoder().encode(text);
  const version = smallestVersion(data.length);
  const codewords = addErrorCorrection(toCodewords(data, version), version);
  const base = drawFunctionPatterns(version);
  placeCodewords(base, codewords);

  let best: { score: number; modules: boolean[][] } | null = null;
  for (let mask = 0; mask < 8; mask++) {
    const modules = base.modules.map((row, y) =>
      row.map((dark, x) => dark !== (!base.reserved[y]![x] && isMasked(mask, x, y))),
    );
    drawFormat(modules, mask);
    const score = penalty(modules);
    if (!best || score < best.score) best = { score, modules };
  }
  return best!.modules;
}

/** One SVG path covering every dark module, offset by the quiet zone. */
export function qrPath(matrix: QrMatrix, quietZone: number): string {
  let path = '';
  matrix.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const start = x;
      while (row[x + 1]) x++;
      const width = x - start + 1;
      path += `M${start + quietZone} ${y + quietZone}h${width}v1h-${width}z`;
    }
  });
  return path;
}

// --- Sizes ---------------------------------------------------------------------

/** Modules available for codewords once every fixed pattern is drawn. */
function rawModules(version: number): number {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    result -= (25 * align - 10) * align - 55;
    if (version >= 7) result -= 36;
  }
  return result;
}

function dataCodewords(version: number): number {
  return Math.floor(rawModules(version) / 8) - ECC_PER_BLOCK[version - 1]! * BLOCK_COUNT[version - 1]!;
}

function countBits(version: number): number {
  return version < 10 ? 8 : 16;
}

function smallestVersion(byteCount: number): number {
  for (let version = 1; version <= BLOCK_COUNT.length; version++) {
    if (4 + countBits(version) + byteCount * 8 <= dataCodewords(version) * 8) return version;
  }
  throw new RangeError('Text is too long for a QR code');
}

// --- Data ------------------------------------------------------------------------

function toCodewords(data: Uint8Array, version: number): number[] {
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // Byte mode.
  push(data.length, countBits(version));
  for (const byte of data) push(byte, 8);

  const capacity = dataCodewords(version) * 8;
  push(0, Math.min(4, capacity - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    codewords.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  }
  return codewords;
}

function gfMultiply(a: number, b: number): number {
  let product = 0;
  for (let i = 7; i >= 0; i--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> i) & 1) * a;
  }
  return product;
}

function generatorPolynomial(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMultiply(result[j]!, root) ^ (result[j + 1] ?? 0);
    }
    root = gfMultiply(root, 2);
  }
  return result;
}

function remainder(data: readonly number[], generator: readonly number[]): number[] {
  const result = generator.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    generator.forEach((coefficient, i) => (result[i]! ^= gfMultiply(coefficient, factor)));
  }
  return result;
}

/** Splits data into blocks, appends each block's check bytes, and interleaves them. */
function addErrorCorrection(data: readonly number[], version: number): number[] {
  const blockCount = BLOCK_COUNT[version - 1]!;
  const generator = generatorPolynomial(ECC_PER_BLOCK[version - 1]!);
  const shortLength = Math.floor(data.length / blockCount);
  const shortBlocks = blockCount - (data.length % blockCount);

  const blocks: number[][] = [];
  for (let i = 0, start = 0; i < blockCount; i++) {
    const length = shortLength + (i < shortBlocks ? 0 : 1);
    blocks.push(data.slice(start, start + length));
    start += length;
  }
  const checks = blocks.map((block) => remainder(block, generator));

  const result: number[] = [];
  for (const group of [blocks, checks]) {
    const longest = Math.max(...group.map((block) => block.length));
    for (let i = 0; i < longest; i++) {
      for (const block of group) if (i < block.length) result.push(block[i]!);
    }
  }
  return result;
}

// --- Drawing ---------------------------------------------------------------------

interface Canvas {
  modules: boolean[][];
  /** Modules that carry a fixed pattern rather than data. */
  reserved: boolean[][];
}

function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const positions = [6];
  for (let position = version * 4 + 10; positions.length < count; position -= step) {
    positions.splice(1, 0, position);
  }
  return positions;
}

function drawFunctionPatterns(version: number): Canvas {
  const size = version * 4 + 17;
  const grid = () => Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const canvas: Canvas = { modules: grid(), reserved: grid() };
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    canvas.modules[y]![x] = dark;
    canvas.reserved[y]![x] = true;
  };

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }

  const positions = alignmentPositions(version);
  const last = positions.length - 1;
  positions.forEach((cx, i) =>
    positions.forEach((cy, j) => {
      // The three finder patterns already fill these corners.
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }),
  );

  for (const [x, y] of formatModules(size).flat()) set(x, y, false);
  set(8, size - 8, true);

  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  return canvas;
}

/** Positions of the two copies of the 15 format bits, least significant first. */
function formatModules(size: number): Array<Array<readonly [x: number, y: number]>> {
  const first: Array<readonly [number, number]> = [];
  for (let i = 0; i <= 5; i++) first.push([8, i]);
  first.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i < 15; i++) first.push([14 - i, 8]);
  const second: Array<readonly [number, number]> = [];
  for (let i = 0; i < 8; i++) second.push([size - 1 - i, 8]);
  for (let i = 8; i < 15; i++) second.push([8, size - 15 + i]);
  return [first, second];
}

function drawFormat(modules: boolean[][], mask: number): void {
  const data = (LEVEL_M << 3) | mask;
  let rest = data;
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  const bits = ((data << 10) | rest) ^ 0x5412;
  for (const copy of formatModules(modules.length)) {
    copy.forEach(([x, y], i) => (modules[y]![x] = ((bits >>> i) & 1) === 1));
  }
}

function placeCodewords({ modules, reserved }: Canvas, codewords: readonly number[]): void {
  const size = modules.length;
  let bit = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // Skip the vertical timing pattern.
    for (let step = 0; step < size; step++) {
      const upward = ((right + 1) & 2) === 0;
      const y = upward ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (reserved[y]![x] || bit >= codewords.length * 8) continue;
        modules[y]![x] = ((codewords[bit >>> 3]! >>> (7 - (bit & 7))) & 1) === 1;
        bit++;
      }
    }
  }
}

function isMasked(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

const FINDER_LIKE = ['10111010000', '00001011101'];

/** Lower is easier to scan. */
function penalty(modules: readonly (readonly boolean[])[]): number {
  const size = modules.length;
  const rows = modules.map((row) => row.map(Number).join(''));
  const columns = modules.map((_, x) => modules.map((row) => Number(row[x])).join(''));
  let score = 0;
  for (const line of [...rows, ...columns]) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    for (const pattern of FINDER_LIKE) {
      for (let at = line.indexOf(pattern); at >= 0; at = line.indexOf(pattern, at + 1)) score += 40;
    }
  }
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const dark = modules[y]![x];
      if (dark === modules[y]![x + 1] && dark === modules[y + 1]![x] && dark === modules[y + 1]![x + 1]) {
        score += 3;
      }
    }
  }
  const darkShare = rows.join('').replaceAll('0', '').length / (size * size);
  return score + Math.floor(Math.abs(darkShare * 100 - 50) / 5) * 10;
}
