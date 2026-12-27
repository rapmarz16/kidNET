import { createReadStream } from 'node:fs';
import { packError } from './issues.js';

/** POSIX ustar plus pax headers for long names and huge files: what `tar -xzf` reads everywhere. */
const BLOCK = 512;
const MAX_PAX_BYTES = 64 * 1024;
const MAX_OCTAL_SIZE = 0o77777777777;
const DEFAULT_MAX_TOTAL_BYTES = 4 * 1024 * 1024 * 1024;
const DEFAULT_MAX_HEADERS = 200_000;
const DEFAULT_MAX_DRAIN_BYTES = 64 * 1024;

export interface ReadTarOptions {
  /** Maximum total uncompressed payload bytes across all entries (tar-bomb guard). */
  maxTotalBytes?: number;
  /** Maximum tar headers including directories and pax records. */
  maxHeaders?: number;
  /** Maximum trailing bytes allowed after the end-of-archive zero block. */
  maxDrainBytes?: number;
}

export interface TarSource {
  path: string;
  size: number;
  /** File contents, or the absolute path of the file to read. */
  content: Buffer | string;
}

export interface TarEntry {
  path: string;
  size: number;
  /** Must be read to the end before asking for the next entry. */
  content: AsyncIterable<Buffer>;
}

// --- Writing -------------------------------------------------------------------

function header(name: Buffer, prefix: Buffer, size: number, type: '0' | 'x'): Buffer {
  const block = Buffer.alloc(BLOCK);
  const octal = (value: number, offset: number, length: number) =>
    block.write(value.toString(8).padStart(length - 1, '0'), offset, 'ascii');
  name.copy(block, 0);
  octal(0o644, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  // A pax record carries sizes that do not fit.
  octal(size > MAX_OCTAL_SIZE ? 0 : size, 124, 12);
  octal(0, 136, 12); // No timestamps, so the same input always gives the same archive.
  block.fill(' ', 148, 156);
  block.write(type, 156, 'ascii');
  block.write('ustar\x0000', 257, 'ascii');
  prefix.copy(block, 345);
  block.write(`${checksum(block).toString(8).padStart(6, '0')}\0 `, 148, 'ascii');
  return block;
}

function checksum(block: Buffer): number {
  let sum = 0;
  // The checksum field itself counts as spaces.
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : block[i]!;
  return sum;
}

/** Splits a path into ustar's name and prefix fields, or returns `null` when it does not fit. */
function splitPath(path: string): { name: Buffer; prefix: Buffer } | null {
  const whole = Buffer.from(path);
  if (whole.length <= 100) return { name: whole, prefix: Buffer.alloc(0) };
  for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1)) {
    const prefix = Buffer.from(path.slice(0, i));
    const name = Buffer.from(path.slice(i + 1));
    if (prefix.length <= 155 && name.length <= 100) return { name, prefix };
  }
  return null;
}

function paxRecord(key: string, value: string): Buffer {
  const rest = Buffer.byteLength(` ${key}=${value}\n`);
  let length = rest + String(rest).length;
  length = rest + String(length).length;
  return Buffer.from(`${length} ${key}=${value}\n`);
}

const padding = (size: number) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

export async function* writeTar(sources: Iterable<TarSource>): AsyncGenerator<Buffer> {
  for (const { path, size, content } of sources) {
    const split = splitPath(path);
    const records: Buffer[] = [];
    if (!split) records.push(paxRecord('path', path));
    if (size > MAX_OCTAL_SIZE) records.push(paxRecord('size', String(size)));
    if (records.length > 0) {
      const pax = Buffer.concat(records);
      yield header(Buffer.from('PaxHeader'), Buffer.alloc(0), pax.length, 'x');
      yield pax;
      yield padding(pax.length);
    }
    const { name, prefix } = split ?? { name: Buffer.from('long-path'), prefix: Buffer.alloc(0) };
    yield header(name, prefix, size, '0');
    let written = 0;
    for await (const chunk of typeof content === 'string' ? createReadStream(content) : [content]) {
      written += (chunk as Buffer).length;
      yield chunk as Buffer;
    }
    if (written !== size) throw new Error(`${path} changed while it was being packed`);
    yield padding(size);
  }
  yield Buffer.alloc(BLOCK * 2);
}

// --- Reading -------------------------------------------------------------------

class ByteReader {
  readonly #chunks: AsyncIterator<Buffer>;
  #buffer: Buffer = Buffer.alloc(0);

  constructor(source: AsyncIterable<Buffer>) {
    this.#chunks = source[Symbol.asyncIterator]();
  }

  /** Between 1 and `limit` bytes. */
  async some(limit: number): Promise<Buffer> {
    while (this.#buffer.length === 0) {
      const next = await this.#chunks.next();
      if (next.done) throw packError('archive-invalid', 'the archive is cut short');
      this.#buffer = next.value;
    }
    const taken = this.#buffer.subarray(0, limit);
    this.#buffer = this.#buffer.subarray(taken.length);
    return taken;
  }

  async exactly(size: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    for (let left = size; left > 0; ) {
      const part = await this.some(left);
      parts.push(part);
      left -= part.length;
    }
    return Buffer.concat(parts);
  }

  async *stream(size: number): AsyncGenerator<Buffer> {
    for (let left = size; left > 0; ) {
      const part = await this.some(left);
      left -= part.length;
      yield part;
    }
  }

  /** Reads to the end, which also makes gunzip check the archive's own checksum, while capping trailing bombs. */
  async drain(maxBytes: number): Promise<void> {
    let drained = this.#buffer.length;
    this.#buffer = Buffer.alloc(0);
    if (drained > maxBytes) throw packError('archive-invalid', 'the archive has too much trailing data');
    for (;;) {
      const next = await this.#chunks.next();
      if (next.done) return;
      drained += next.value.length;
      if (drained > maxBytes) throw packError('archive-invalid', 'the archive has too much trailing data');
    }
  }
}

function text(block: Buffer, offset: number, length: number): string {
  const field = block.subarray(offset, offset + length);
  const end = field.indexOf(0);
  return field.toString('utf8', 0, end === -1 ? length : end);
}

function parseSize(block: Buffer): number {
  // GNU tar marks sizes above 8 GiB with the top bit and stores them in binary.
  let size: number;
  if (block[124]! & 0x80) {
    if (block[124] !== 0x80 || block[125] !== 0 || block[126] !== 0 || block[127] !== 0) {
      throw packError('archive-invalid', 'an entry has an invalid size');
    }
    size = Number(block.readBigUInt64BE(128));
  } else {
    size = /^\s*[0-7]+\s*$/.test(text(block, 124, 12)) ? parseInt(text(block, 124, 12), 8) : NaN;
  }
  if (!Number.isSafeInteger(size) || size < 0) throw packError('archive-invalid', 'an entry has an invalid size');
  return size;
}

function parsePax(data: Buffer): Map<string, string> {
  const records = new Map<string, string>();
  for (let offset = 0; offset < data.length; ) {
    const space = data.indexOf(0x20, offset);
    const length = Number(data.toString('ascii', offset, Math.max(space, offset)));
    const end = offset + length;
    if (
      !Number.isInteger(length) ||
      length < 5 ||
      end > data.length ||
      end <= space ||
      data[end - 1] !== 0x0a
    ) {
      throw packError('archive-invalid', 'an extended header is malformed');
    }
    const record = data.toString('utf8', space + 1, end - 1);
    const equals = record.indexOf('=');
    if (equals <= 0) throw packError('archive-invalid', 'an extended header is malformed');
    records.set(record.slice(0, equals), record.slice(equals + 1));
    offset = end;
  }
  return records;
}

function isUnsafeTarPath(path: string, allowEmpty: boolean): boolean {
  if (path === '') return !allowEmpty;
  if (path.startsWith('/') || path.includes('\\') || /^[A-Za-z]:/.test(path)) return true;
  return path.split('/').includes('..');
}

/**
 * Yields the regular files of an uncompressed tar stream. Links, devices, traversal paths,
 * oversized archives and anything else that is not a plain file or folder are errors.
 */
export async function* readTar(
  source: AsyncIterable<Buffer>,
  options: ReadTarOptions = {},
): AsyncGenerator<TarEntry> {
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
  const maxHeaders = options.maxHeaders ?? DEFAULT_MAX_HEADERS;
  const maxDrainBytes = options.maxDrainBytes ?? DEFAULT_MAX_DRAIN_BYTES;
  const reader = new ByteReader(source);
  let pax = new Map<string, string>();
  let hasPax = false;
  let headers = 0;
  let totalBytes = 0;
  for (;;) {
    const block = await reader.exactly(BLOCK);
    if (block.every((byte) => byte === 0)) break;
    if (++headers > maxHeaders) throw packError('archive-invalid', 'the archive has too many headers');
    if (parseInt(text(block, 148, 8), 8) !== checksum(block)) {
      throw packError('archive-invalid', 'not a tar archive, or its header is damaged');
    }
    const type = String.fromCharCode(block[156]!);
    const prefix = text(block, 257, 5) === 'ustar' ? text(block, 345, 155) : '';
    const name = text(block, 0, 100);
    const path = (pax.get('path') ?? (prefix ? `${prefix}/${name}` : name)).replace(/^(?:\.\/)+/, '');
    const paxSize = pax.get('size');
    const size =
      paxSize !== undefined ? (/^\d+$/.test(paxSize) ? Number(paxSize) : NaN) : parseSize(block);
    if (!Number.isSafeInteger(size) || size < 0) {
      throw packError('archive-invalid', 'an entry has an invalid size', path);
    }

    if (type === 'x') {
      if (hasPax) throw packError('archive-invalid', 'repeated extended headers are not allowed');
      if (size > MAX_PAX_BYTES) throw packError('archive-invalid', 'an extended header is too large');
      pax = parsePax(await reader.exactly(size));
      hasPax = true;
      await reader.exactly(padding(size).length);
      continue;
    }
    pax = new Map();
    hasPax = false;
    if (type === '5') {
      if (size !== 0) throw packError('archive-invalid', 'a directory entry must not contain data', path);
      if (isUnsafeTarPath(path.replace(/\/+$/, ''), true)) {
        throw packError('unsafe-path', 'directory path leaves the pack folder', path);
      }
      continue; // Folders are created as their files need them.
    }
    if (type !== '0' && type !== '\0') {
      const kind = type === '1' || type === '2' ? 'links are' : `entry type "${type}" is`;
      throw packError('unsafe-path', `${kind} not allowed in packs`, path);
    }
    if (isUnsafeTarPath(path, false)) {
      throw packError('unsafe-path', 'would be written outside the pack folder', path);
    }
    totalBytes += size;
    if (totalBytes > maxTotalBytes) {
      throw packError('archive-invalid', 'the archive exceeds the maximum allowed size', path);
    }
    yield { path, size, content: reader.stream(size) };
    await reader.exactly(padding(size).length);
  }
  await reader.drain(maxDrainBytes);
}
