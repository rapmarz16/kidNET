import { describe, expect, it } from 'vitest';
import { encodeQr, qrPath, type QrMatrix } from '../src/lib/qr.js';

/** Where the 15 format bits sit beside the top-left finder pattern, least significant first. */
const FORMAT_CELLS = [
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8],
  [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
] as const;

const rows = (matrix: QrMatrix) => matrix.map((row) => row.map((dark) => (dark ? '#' : '.')).join(''));

describe('encodeQr', () => {
  // OpenCV's QR detector read this exact picture back as the same text.
  it('draws a known Wi-Fi code', () => {
    expect(rows(encodeQr('WIFI:T:WPA;S:KidNet;P:cozy-fox-42;;'))).toMatchSnapshot();
  });

  it('grows with the text and rejects text beyond its largest size', () => {
    const sizeFor = (length: number) => encodeQr('a'.repeat(length)).length;
    expect([1, 14, 15, 213, 214].map(sizeFor)).toEqual([21, 21, 25, 57, 61]);
    expect(() => sizeFor(700)).toThrow(RangeError);
    // Eight accented letters take 16 bytes.
    expect(encodeQr('é'.repeat(8))).toHaveLength(25);
  });

  it.each(['x', 'WIFI:T:WPA;S:KidNet;P:password;;', 'y'.repeat(300)])('draws the fixed patterns of %s', (text) => {
    const matrix = encodeQr(text);
    const size = matrix.length;
    const finder = ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'];
    for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]] as const) {
      expect(rows(matrix).slice(top, top + 7).map((row) => row.slice(left, left + 7))).toEqual(finder);
    }
    for (let i = 8; i < size - 8; i++) expect(matrix[6]![i]).toBe(i % 2 === 0);

    const format = FORMAT_CELLS.reduce((bits, [y, x], i) => bits | (Number(matrix[y]![x]) << i), 0) ^ 0x5412;
    expect(format >>> 13).toBe(0); // Medium error correction.
    let rest = format;
    for (let bit = 14; bit >= 10; bit--) if ((rest >>> bit) & 1) rest ^= 0x537 << (bit - 10);
    expect(rest).toBe(0); // The format bits pass their own check.
  });
});

it('qrPath merges runs of dark modules and leaves the quiet zone', () => {
  expect(qrPath([[true, true, false], [false, false, true]], 4)).toBe('M4 4h2v1h-2zM6 5h1v1h-1z');
});
