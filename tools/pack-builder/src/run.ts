import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildGeoPhotoPack } from './geo.js';
import { wrapPmtilesPack } from './pmtiles.js';
import { PackError, errorsIn, formatIssue, type Issue } from './issues.js';
import { buildPack, extractPack, scanPack, verifyPack } from './pack.js';
import {
  PLAY_SOURCES_LOCK,
  SOURCES_LOCK,
  STORAGE_TIERS,
  loadSources,
  planStaging,
  stageSource,
  type StorageTier,
} from './sources.js';

const USAGE = `Usage: pack-builder <command>

  scan <folder>                          Check licenses, file names, executables and external URLs
  build <folder> [--out <folder>]        Scan, checksum and write <slug>-<version>.kidpack
  verify <file.kidpack | folder>         Check an archive or an installed pack, including checksums
  extract <file.kidpack> --out <folder>  Verify, then install as <folder>/<slug>
  build-geo-pack <folder> --out <dir> [--slug <slug>] [--title <title>] [--allow-personal-nc]
                                         Supply locations.json with a locations array. Each row is
                                         a geo-sources.lock.json entry plus a relative image path
                                         in "image". Source links stay out of the archive.
  wrap-pmtiles <file.pmtiles> --slug <slug> --title <title> --out <dir>
               [--license-spdx BYO-LOCAL|CC-BY-SA-4.0] [--attribution <text>]
                                         Package a local v3 atlas. Defaults to BYO-LOCAL.
  stage-learn [--dry-run] [--tier starter|standard|full] [--out <folder>]
                                         Fetch the pinned Learn sources in sources.lock.json. Uses
                                         the internet unless --dry-run is given.
  stage-play [--dry-run] [--tier starter|standard|full] [--out <folder>]
                                         Fetch the pinned Play & Create sources in
                                         play-sources.lock.json. Uses the internet unless --dry-run.

  --allow-personal-nc   Accept CC-BY-NC-SA-4.0, for personal builds that are never shared
`;

export interface CliIo {
  out(line: string): void;
  err(line: string): void;
  /** Folder that relative paths start from. */
  cwd: string;
}

class UsageError extends Error {}

/** Runs one command. Returns the exit code: 0 for success, 1 for a rejected pack, 2 for bad usage. */
export async function run(args: readonly string[], io: CliIo): Promise<number> {
  try {
    return await dispatch(args, io);
  } catch (error) {
    if (error instanceof PackError) {
      for (const issue of error.issues) io.err(formatIssue(issue));
      return 1;
    }
    const { code, message } = error as NodeJS.ErrnoException;
    if (error instanceof UsageError || code?.startsWith('ERR_PARSE_ARGS')) {
      io.err(`${message}\n\n${USAGE}`);
      return 2;
    }
    io.err(message);
    return 1;
  }
}

async function dispatch(args: readonly string[], io: CliIo): Promise<number> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      slug: { type: 'string' },
      title: { type: 'string' },
      'license-spdx': { type: 'string' },
      attribution: { type: 'string' },
      tier: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      'allow-personal-nc': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    io.out(USAGE);
    return 0;
  }
  const [command, target, ...extra] = positionals;
  if (command !== 'wrap-pmtiles' && (values['license-spdx'] !== undefined || values.attribution !== undefined)) {
    throw new UsageError('--license-spdx and --attribution are only for wrap-pmtiles');
  }
  if (command !== 'build-geo-pack' && command !== 'wrap-pmtiles' &&
    (values.slug !== undefined || values.title !== undefined)) {
    throw new UsageError('--slug and --title require build-geo-pack or wrap-pmtiles');
  }
  const options = { allowPersonalNc: values['allow-personal-nc'] };
  const path = (value: string) => resolve(io.cwd, value);
  const source = () => {
    if (target === undefined || extra.length > 0) throw new UsageError(`${command} needs exactly one path`);
    return path(target);
  };
  const warn = (issues: readonly Issue[]) => {
    for (const issue of issues) io.err(formatIssue(issue));
  };

  switch (command) {
    case 'build-geo-pack':
    case 'wrap-pmtiles': {
      const input = source();
      if (!values.out) throw new UsageError(`${command} needs --out <dir>`);
      if (values['dry-run'] || values.tier !== undefined) {
        throw new UsageError('--dry-run and --tier are only for stage-learn');
      }
      const { slug, title } = values;
      const outDir = path(values.out);
      let result;
      if (command === 'wrap-pmtiles') {
        if (!slug || !title) throw new UsageError('wrap-pmtiles needs --slug and --title');
        if (options.allowPersonalNc) throw new UsageError('wrap-pmtiles does not accept --allow-personal-nc');
        result = await wrapPmtilesPack(input, {
          outDir, slug, title, licenseSpdx: values['license-spdx'], attribution: values.attribution,
        });
      } else {
        result = await buildGeoPhotoPack(input, { ...options, outDir, slug, title });
      }
      warn(result.warnings);
      io.out(`Built ${result.file}\nSHA-256 ${result.sha256}`);
      return 0;
    }
    case 'scan': {
      const { files, issues } = await scanPack(source(), options);
      warn(issues);
      const errors = errorsIn(issues).length;
      io.out(`${files.length} files, ${errors} errors, ${issues.length - errors} warnings`);
      return errors > 0 ? 1 : 0;
    }
    case 'build': {
      const result = await buildPack(source(), path(values.out ?? '.'), options);
      warn(result.warnings);
      io.out(`Built ${result.file}\nSHA-256 ${result.sha256}`);
      return 0;
    }
    case 'verify': {
      const { manifest, warnings } = await verifyPack(source(), options);
      warn(warnings);
      io.out(`${manifest.pack.slug} ${manifest.pack.version} is intact (${manifest.items.length} items)`);
      return 0;
    }
    case 'extract': {
      if (values.out === undefined) throw new UsageError('extract needs --out <folder>');
      const { dir, warnings } = await extractPack(source(), path(values.out), options);
      warn(warnings);
      io.out(`Installed in ${dir}`);
      return 0;
    }
    case 'stage-learn':
    case 'stage-play': {
      if (target !== undefined) throw new UsageError(`${command} takes no path`);
      const tier = (values.tier ?? 'starter') as StorageTier;
      if (!STORAGE_TIERS.includes(tier)) throw new UsageError(`Unknown tier "${values.tier}"`);
      const lockFile = command === 'stage-play' ? PLAY_SOURCES_LOCK : SOURCES_LOCK;
      return stageLock(lockFile, { ...options, tier }, path(values.out ?? '.dev-data/staging'), values['dry-run'], io);
    }
    default:
      throw new UsageError(command === undefined ? 'No command given' : `Unknown command "${command}"`);
  }
}

async function stageLock(
  lockFile: string,
  options: { tier: StorageTier; allowPersonalNc: boolean },
  outDir: string,
  isDryRun: boolean,
  io: CliIo,
): Promise<number> {
  const steps = planStaging(await loadSources(lockFile), options);
  let totalMb = 0;
  let failures = 0;
  for (const { source, blocked } of steps) {
    const { slug, licenseSpdx, storageTier, approxSizeMb, delivery } = source;
    const label = `${slug} (${licenseSpdx}, ${storageTier}, ~${approxSizeMb} MB)`;
    if (blocked) {
      io.out(`BLOCKED ${label}: ${blocked}`);
      continue;
    }
    if (delivery.kind === 'manual') {
      io.out(`MANUAL  ${label}: ${delivery.url}\n        ${source.notes}`);
      continue;
    }
    totalMb += approxSizeMb;
    const pin = delivery.kind === 'git' ? `commit ${delivery.commit}` : `sha256 ${delivery.sha256}`;
    io.out(`${isDryRun ? 'WOULD FETCH' : 'FETCH'} ${label}: ${delivery.url} @ ${pin}`);
    if (isDryRun) continue;
    try {
      io.out(`        ${await stageSource(source, outDir)}`);
    } catch (error) {
      failures++;
      io.err(`        failed: ${(error as Error).message}`);
    }
  }
  io.out(`${isDryRun ? 'Nothing was downloaded. ' : ''}Tier ${options.tier}: ~${Math.round(totalMb)} MB to fetch.`);
  return failures > 0 ? 1 : 0;
}
