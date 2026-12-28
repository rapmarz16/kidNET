import { existsSync, readFileSync } from 'node:fs';
import { arch, freemem, loadavg, platform, totalmem } from 'node:os';
import type { AppContext } from '../context.js';
import { FLUSH_INTERVAL_MS } from '../quota/tracker.js';
import { diskSpace, fileBytes, folderBytes } from '../storage.js';

const RUN_DIR = '/run/kidnet';
const NGINX_SITES = ['/etc/nginx/sites-enabled/kidnet', '/etc/nginx/sites-available/kidnet'];

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function cpuTempC(): number | null {
  const milli = Number.parseInt(readText('/sys/class/thermal/thermal_zone0/temp') ?? '', 10);
  return Number.isFinite(milli) ? Math.round(milli / 100) / 10 : null;
}

/** The type of the file system that holds `path`, from the text of `/proc/mounts`. */
export function mountTypeOf(mounts: string, path: string): string | null {
  let best = { point: '', type: null as string | null };
  for (const line of mounts.split('\n')) {
    const [, point, type] = line.split(' ');
    if (point === undefined || type === undefined || point.length < best.point.length) continue;
    // On a tie the later line wins, because it is mounted on top.
    if (path === point || path.startsWith(point === '/' ? '/' : `${point}/`)) best = { point, type };
  }
  return best.type;
}

function isRunDirInMemory(): boolean | null {
  const mounts = existsSync(RUN_DIR) ? readText('/proc/mounts') : null;
  return mounts === null ? null : mountTypeOf(mounts, RUN_DIR) === 'tmpfs';
}

function isAccessLogOff(): boolean | null {
  for (const path of NGINX_SITES) {
    const text = readText(path);
    if (text === null) continue;
    const settings = [...text.matchAll(/^\s*access_log\s+([^;]+);/gm)].map((match) => match[1]!.trim());
    return settings.length > 0 && settings.every((setting) => setting === 'off');
  }
  return null;
}

/** What a parent needs to judge whether the box itself is well. Reads only. */
export async function readHealth(ctx: AppContext) {
  const { dbPath, packsDir, creationsDir } = ctx.config;
  const { rss, heapUsed } = process.memoryUsage();
  const packs = diskSpace(packsDir);
  const [one = 0, five = 0, fifteen = 0] = loadavg();
  const journalMode = String(ctx.db.pragma('journal_mode', { simple: true }));
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    platform: platform(),
    arch: arch(),
    memory: { rssBytes: rss, heapUsedBytes: heapUsed, totalBytes: totalmem(), freeBytes: freemem() },
    loadAvg: [one, five, fifteen] as [number, number, number],
    cpuTempC: cpuTempC(),
    storage: {
      dbBytes: await fileBytes(dbPath),
      walBytes: await fileBytes(`${dbPath}-wal`),
      packsFreeBytes: packs.freeBytes,
      packsTotalBytes: packs.totalBytes,
      creationsBytes: await folderBytes(creationsDir),
    },
    wear: {
      walMode: journalMode === 'wal',
      journalMode,
      heartbeatFlushSeconds: FLUSH_INTERVAL_MS / 1000,
      tmpfsRunKidnet: isRunDirInMemory(),
      nginxAccessLogOff: isAccessLogOff(),
      // /ws/fridge rate-limits messages and coalesces drag moves into batched SQLite writes.
      fridgeDragThrottled: true,
    },
  };
}
