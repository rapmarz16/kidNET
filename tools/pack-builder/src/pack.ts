import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rename, rm, stat, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { createKidpackManifestSchema, type KidpackManifest } from '@kidnet/shared';
import { isPortablePath, listFiles, sha256File, type PackFile } from './files.js';
import { scanFile } from './hygiene.js';
import { PackError, errorsIn, packError, type Issue } from './issues.js';
import {
  NEEDS_SOURCE_OFFER,
  buildCredits,
  checkLicense,
  type CreditNotice,
  type LicenseOptions,
} from './license.js';
import { readTar, writeTar, type TarSource } from './tar.js';

export const MANIFEST_FILE = 'manifest.json';
export const CHECKSUMS_FILE = 'checksums.sha256';
export const CREDITS_FILE = 'CREDITS.json';
export const MAX_THUMBNAIL_BYTES = 150 * 1024;
export const DEFAULT_MAX_EXTRACT_BYTES = 4 * 1024 * 1024 * 1024;
const MAX_ENTRIES = 100_000;
/** docs/04 §1.3: installing needs 1.25 times the pack's own size. */
const DISK_MARGIN = 1.25;

export interface ExtractOptions extends LicenseOptions {
  /** Maximum uncompressed payload bytes allowed when extracting an archive (tar-bomb guard). */
  maxBytes?: number;
}

export interface ScanResult {
  /** `null` when it is missing or invalid. */
  manifest: KidpackManifest | null;
  files: PackFile[];
  issues: Issue[];
}

export interface PackResult {
  manifest: KidpackManifest;
  credits: CreditNotice[];
  warnings: Issue[];
}

// --- Scanning --------------------------------------------------------------------

/**
 * Checks a source folder: manifest, licenses, file names, executables, external URLs and
 * thumbnails. A source may leave out `offlineVerified`, because passing this scan is what earns it.
 */
export function scanPack(dir: string, options: LicenseOptions = {}): Promise<ScanResult> {
  return scan(dir, options, true);
}

async function scan(dir: string, options: LicenseOptions, isSource: boolean): Promise<ScanResult> {
  const { files, issues } = await listFiles(dir);
  for (const file of files) issues.push(...(await scanFile(file)));

  let manifest: KidpackManifest | null = null;
  const manifestFile = files.find((file) => file.path === MANIFEST_FILE);
  if (!manifestFile) {
    issues.push({ severity: 'error', code: 'manifest-invalid', path: MANIFEST_FILE, message: 'is missing' });
  } else {
    const checked = checkManifest(await readFile(manifestFile.absolute, 'utf8'), options, isSource);
    manifest = checked.manifest;
    issues.push(...checked.issues);
  }
  if (manifest) issues.push(...checkReferences(manifest, files));
  return { manifest, files, issues };
}

function checkManifest(
  json: string,
  options: LicenseOptions,
  isSource: boolean,
): { manifest: KidpackManifest | null; issues: Issue[] } {
  const invalid = (message: string): Issue => ({
    severity: 'error',
    code: 'manifest-invalid',
    path: MANIFEST_FILE,
    message,
  });
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { manifest: null, issues: [invalid('is not valid JSON')] };
  }

  const issues: Issue[] = [];
  const items = (raw as { items?: unknown } | null)?.items;
  for (const item of Array.isArray(items) ? items : []) {
    if (typeof item !== 'object' || item === null) continue;
    const { slug = 'item without a slug', licenseSpdx, sourceUrl } = item as Record<string, unknown>;
    const problem = checkLicense(licenseSpdx, options);
    if (problem) {
      const message = `${String(slug)}: ${problem.message}`;
      issues.push({ severity: 'error', code: problem.code, path: MANIFEST_FILE, message });
    } else if (NEEDS_SOURCE_OFFER.test(String(licenseSpdx)) && !sourceUrl) {
      issues.push({
        severity: 'warning',
        code: 'source-url-missing',
        path: MANIFEST_FILE,
        message: `${String(slug)}: ${String(licenseSpdx)} needs a sourceUrl for its source offer`,
      });
    }
    if (isSource) (item as Record<string, unknown>).offlineVerified = true;
  }

  const schema = createKidpackManifestSchema({
    allowPersonalNonCommercial: options.allowPersonalNc ?? false,
  });
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { manifest: parsed.data as KidpackManifest, issues };
  for (const issue of parsed.error.issues) {
    // Already reported above, in words that say what to do.
    if (issue.path[0] === 'items' && issue.path[2] === 'licenseSpdx') continue;
    issues.push(invalid(`${issue.path.join('.')}: ${issue.message}`));
  }
  return { manifest: null, issues };
}

function checkReferences(manifest: KidpackManifest, files: readonly PackFile[]): Issue[] {
  const issues: Issue[] = [];
  const byPath = new Map(files.map((file) => [file.path, file]));
  const missing = (slug: string, field: string, path: string) =>
    issues.push({ severity: 'error', code: 'file-missing', path, message: `is the ${field} of ${slug}` });
  for (const { slug, entryPath, thumbnail } of manifest.items) {
    if (entryPath != null && !byPath.has(entryPath)) missing(slug, 'entryPath', entryPath);
    if (thumbnail == null) continue;
    const file = byPath.get(thumbnail);
    if (!file) missing(slug, 'thumbnail', thumbnail);
    else if (file.size > MAX_THUMBNAIL_BYTES) {
      issues.push({
        severity: 'error',
        code: 'thumbnail-too-large',
        path: thumbnail,
        message: `is ${Math.ceil(file.size / 1024)} KB; the limit is ${MAX_THUMBNAIL_BYTES / 1024} KB`,
      });
    }
  }
  return issues;
}

/** Throws unless the scan is clean. Returns what later steps need. */
function requireClean({ manifest, issues }: ScanResult): PackResult {
  const errors = errorsIn(issues);
  if (errors.length > 0 || !manifest) throw new PackError(errors);
  return { manifest, credits: buildCredits(manifest), warnings: [...issues] };
}

// --- Checksums ---------------------------------------------------------------------

function parseChecksums(text: string): Map<string, string> {
  const sums = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    if (line === '') continue;
    // The format of `sha256sum`, so that `sha256sum -c` works too.
    const match = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    if (!match || sums.has(match[2]!)) {
      throw packError('checksum-invalid', 'has a malformed or repeated line', CHECKSUMS_FILE);
    }
    sums.set(match[2]!, match[1]!);
  }
  return sums;
}

async function checkChecksums(files: readonly PackFile[]): Promise<Issue[]> {
  const issues: Issue[] = [];
  const add = (code: Issue['code'], path: string, message: string) =>
    issues.push({ severity: 'error', code, path, message });
  const list = files.find((file) => file.path === CHECKSUMS_FILE);
  if (!list) {
    add('checksum-missing', CHECKSUMS_FILE, 'is missing');
    return issues;
  }
  const sums = parseChecksums(await readFile(list.absolute, 'utf8'));
  for (const file of files) {
    if (file === list) continue;
    const expected = sums.get(file.path);
    sums.delete(file.path);
    if (expected === undefined) add('checksum-missing', file.path, `is not listed in ${CHECKSUMS_FILE}`);
    else if ((await sha256File(file.absolute)) !== expected) {
      add('checksum-mismatch', file.path, 'does not match its SHA-256 checksum');
    }
  }
  for (const path of sums.keys()) add('file-missing', path, `is listed in ${CHECKSUMS_FILE} but missing`);
  return issues;
}

// --- Building ----------------------------------------------------------------------

export interface BuildResult extends PackResult {
  file: string;
  sha256: string;
}

/** Scans a source folder and writes `<slug>-<version>.kidpack` into `outDir`. Never edits the source. */
export async function buildPack(
  dir: string,
  outDir: string,
  options: LicenseOptions = {},
): Promise<BuildResult> {
  const scanned = await scanPack(dir, options);
  const result = requireClean(scanned);
  const { manifest, credits } = result;

  const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
  const generated = [MANIFEST_FILE, CREDITS_FILE, CHECKSUMS_FILE];
  const sources: TarSource[] = [
    ...[
      { path: MANIFEST_FILE, content: json(manifest) },
      { path: CREDITS_FILE, content: json({ entries: credits }) },
    ].map((source) => ({ ...source, size: source.content.length })),
    ...scanned.files
      .filter((file) => !generated.includes(file.path))
      .map(({ path, size, absolute }) => ({ path, size, content: absolute })),
  ];
  let checksums = '';
  for (const { path, content } of sources) {
    const sum =
      typeof content === 'string'
        ? await sha256File(content)
        : createHash('sha256').update(content).digest('hex');
    checksums += `${sum}  ${path}\n`;
  }
  const list = Buffer.from(checksums);
  // Second, so an installer can read both control files without unpacking everything.
  sources.splice(1, 0, { path: CHECKSUMS_FILE, size: list.length, content: list });

  await mkdir(outDir, { recursive: true });
  const file = join(outDir, `${manifest.pack.slug}-${manifest.pack.version}.kidpack`);
  const partial = `${file}.${randomUUID()}.partial`;
  try {
    await pipeline(Readable.from(writeTar(sources)), createGzip(), createWriteStream(partial));
    await rename(partial, file);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  return { ...result, file, sha256: await sha256File(file) };
}

// --- Verifying and extracting ------------------------------------------------------

async function verifyFolder(dir: string, options: LicenseOptions): Promise<PackResult> {
  const scanned = await scan(dir, options, false);
  scanned.issues.push(...(await checkChecksums(scanned.files)));
  return requireClean(scanned);
}

/** Unpacks into an empty folder that nobody else writes to. Nothing in it is trusted yet. */
async function unpack(archive: string, dir: string, maxBytes: number = DEFAULT_MAX_EXTRACT_BYTES): Promise<void> {
  const { bavail, bsize } = await statfs(dir);
  let budget = Math.min(maxBytes, (bavail * bsize) / DISK_MARGIN);
  let entries = 0;
  const gunzip = createGunzip();
  const reading = pipeline(createReadStream(archive), gunzip);
  // Reported through the loop below, which reads from the same stream.
  reading.catch(() => {});
  try {
    for await (const entry of readTar(gunzip, { maxTotalBytes: maxBytes })) {
      if (!isPortablePath(entry.path)) {
        throw packError('unsafe-path', 'would be written outside the pack folder', entry.path);
      }
      if (++entries > MAX_ENTRIES) throw packError('archive-invalid', 'the archive has too many files');
      budget -= entry.size;
      if (budget < 0) throw packError('archive-invalid', 'there is not enough free disk space');
      const target = join(dir, entry.path);
      await mkdir(dirname(target), { recursive: true });
      // `wx` refuses repeated names, including ones that differ only by case on Windows.
      await pipeline(entry.content, createWriteStream(target, { flags: 'wx', mode: 0o644 }));
    }
    await reading;
  } catch (error) {
    if (error instanceof PackError) throw error;
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === 'EEXIST') throw packError('unsafe-path', 'the archive contains the same file twice');
    if (code?.startsWith('Z_')) throw packError('archive-invalid', `the archive is damaged (${message})`);
    throw error;
  } finally {
    gunzip.destroy();
  }
}

/** Verifies a `.kidpack` archive, or a folder it was extracted to. Throws `PackError`. */
export async function verifyPack(path: string, options: ExtractOptions = {}): Promise<PackResult> {
  if ((await stat(path)).isDirectory()) return verifyFolder(path, options);
  const dir = await mkdtemp(join(tmpdir(), 'kidpack-verify-'));
  try {
    await unpack(path, dir, options.maxBytes);
    return await verifyFolder(dir, options);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

/**
 * Verifies an archive and installs it as `<packsDir>/<slug>`, the layout kidnet-server loads. The
 * folder appears only once everything has passed, and an existing one is never replaced.
 */
export async function extractPack(
  archive: string,
  packsDir: string,
  options: ExtractOptions = {},
): Promise<PackResult & { dir: string }> {
  await mkdir(packsDir, { recursive: true });
  // On the same disk, so the final step is a rename. The dot keeps the server from loading it.
  const partial = await mkdtemp(join(packsDir, '.partial-'));
  try {
    await unpack(archive, partial, options.maxBytes);
    const result = await verifyFolder(partial, options);
    const dir = join(packsDir, result.manifest.pack.slug);
    if (await stat(dir).catch(() => null)) {
      throw packError('archive-invalid', `${dir} already exists; remove it first`);
    }
    // mkdtemp makes private folders. nginx reads packs through the group that setgid passes down.
    await chmod(partial, 0o2750);
    await rename(partial, dir);
    return { ...result, dir };
  } finally {
    await rm(partial, { recursive: true, force: true, maxRetries: 3 });
  }
}
