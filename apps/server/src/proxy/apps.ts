import { createReadStream } from 'node:fs';
import { posix } from 'node:path';
import { isSafeRelativePath } from '@kidnet/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requireChild } from '../auth/guards.js';
import type { ContentItem, PackEntry } from '../content/store.js';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requirePermitted, requireTime } from './gate.js';
import { mimeType, resolvePackFile } from './pack-files.js';

const APP_PROD_CONNECT_SRC = "'self' ws://kid.net";
const APP_DEV_CONNECT_SRC = "'self' ws://127.0.0.1:* ws://localhost:*";

/**
 * Third-party games and built-in studios run in a sandbox even when opened outside the portal's
 * iframe (docs/03 §5.2). `allow-forms`, `allow-downloads`, and `allow-modals` allow studio exports
 * and `window.print()`, while `allow-popups` and `allow-top-navigation` stay off.
 */
export function buildAppContentSecurityPolicy(devSim: boolean): string {
  return [
    'sandbox allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-downloads allow-modals',
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    `connect-src ${devSim ? APP_DEV_CONNECT_SRC : APP_PROD_CONNECT_SRC}`,
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export const APP_CONTENT_SECURITY_POLICY = buildAppContentSecurityPolicy(false);

/** Matches the internal location in system/pi-os/templates/nginx/kidnet.conf. */
const INTERNAL_PREFIX = '/_internal/packs/';
/** These list a pack's other items, which this child may not be allowed to know about. */
const PACK_METADATA = new Set(['manifest.json', 'checksums.sha256', 'credits.json']);

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** `/apps/:slug/<path inside the pack>`: files of installed games and apps, for children allowed to open them. */
export function registerAppsRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { content, config } = ctx;
  const appCsp = buildAppContentSecurityPolicy(config.devSim);

  const serve = async (request: FastifyRequest, reply: FastifyReply) => {
    const child = requireChild(ctx, request);
    const params = request.params as { slug: string; '*'?: string };
    const item = content.findBySlug(params.slug);
    if (!item) throw new ApiError(404, 'content_not_found', 'No such game or app');
    requireTime(ctx, child.profileId, item.wing);
    requirePermitted(ctx, child.profileId, item.id);

    let path = params['*'] ?? '';
    if (path === '') {
      if (item.zimId !== null && item.itemType === 'zim_archive') {
        return reply.redirect(`/kiwix/content/${item.zimId}/`);
      }
      if (item.entryPath === null) throw new ApiError(404, 'not_found', 'This item has nothing to open');
      // Relative links only work from the entry file's own folder, with a slash after the slug.
      if (item.entryPath.includes('/') || params['*'] === undefined) {
        return reply.redirect(`/apps/${item.slug}/${encodePath(item.entryPath)}`);
      }
      path = item.entryPath;
    }

    if (!isSafeRelativePath(path)) throw new ApiError(400, 'unsafe_path', 'That path is not allowed');
    const file = await resolvePackFile(config.packsDir, item.packSlug, path);
    if (PACK_METADATA.has(file.path.toLowerCase())) throw new ApiError(404, 'not_found', 'That file is not in this pack');
    requireOwnFile(child.profileId, item, file.path);

    // Opening a game counts as using its wing, even if the portal is not there to say so.
    if (file.path === item.entryPath) {
      ctx.tracker.heartbeat(child.id, { wing: item.wing, itemId: item.id, active: true });
    }
    reply
      // In development, edited games must show up on the next open instead of a day later.
      .header('cache-control', config.devSim && !config.useXAccel ? 'no-store' : 'private, max-age=86400')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', appCsp)
      .type(mimeType(file.path));
    if (config.useXAccel) {
      // eslint-disable-next-line no-control-regex
      if (/[\x00-\x1f\x7f]/.test(file.path)) throw new ApiError(400, 'unsafe_path', 'That path is not allowed');
      return reply.header('x-accel-redirect', `${INTERNAL_PREFIX}${item.packSlug}/${encodePath(file.path)}`).send('');
    }
    reply.header('accept-ranges', 'bytes');
    const rangeHeader = request.headers.range;
    if (typeof rangeHeader === 'string') {
      const parsed = parseByteRange(rangeHeader, file.size);
      if (parsed === null) {
        return reply
          .code(416)
          .header('content-range', `bytes */${file.size}`)
          .send('');
      }
      const { start, end } = parsed;
      return reply
        .code(206)
        .header('content-range', `bytes ${start}-${end}/${file.size}`)
        .header('content-length', end - start + 1)
        .send(createReadStream(file.absolute, { start, end }));
    }
    return reply.header('content-length', file.size).send(createReadStream(file.absolute));
  };

  app.get('/apps/:slug', serve);
  app.get('/apps/:slug/*', serve);

  /**
   * One pack can hold items for different ages, so being allowed one of them must not open the
   * others. A file belongs to the items whose entry file is in the nearest folder above it. Files
   * that belong to nobody, such as a shared library folder, are open to every item in the pack.
   */
  function requireOwnFile(profileId: string, item: ContentItem, path: string): void {
    const owners = ownersOf(path, content.packEntries(item.packId));
    if (owners.length === 0 || owners.some((owner) => owner.id === item.id)) return;
    const isOpen = owners.some((owner) => {
      try {
        requireTime(ctx, profileId, owner.wing);
        requirePermitted(ctx, profileId, owner.id);
        return true;
      } catch (error) {
        if (error instanceof ApiError) return false;
        throw error;
      }
    });
    if (!isOpen) throw new ApiError(403, 'not_in_item', 'That file belongs to something else');
  }
}

function parseByteRange(header: string, size: number): { start: number; end: number } | null {
  if (size <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') return null;
  if (startStr === '') {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(startStr);
  if (!Number.isSafeInteger(start) || start >= size) return null;
  if (endStr === '') return { start, end: size - 1 };
  const rawEnd = Number(endStr);
  if (!Number.isSafeInteger(rawEnd) || start > rawEnd) return null;
  return { start, end: Math.min(rawEnd, size - 1) };
}

function ownersOf(path: string, items: readonly PackEntry[]): PackEntry[] {
  const exact = items.filter((item) => item.entryPath === path || item.thumbnailPath === path);
  if (exact.length > 0) return exact;
  let nearest = -1;
  let owners: PackEntry[] = [];
  for (const item of items) {
    if (item.entryPath === null) continue;
    const folder = posix.dirname(item.entryPath);
    const prefix = folder === '.' ? '' : `${folder}/`;
    if (!path.startsWith(prefix) || prefix.length < nearest) continue;
    if (prefix.length > nearest) owners = [];
    nearest = prefix.length;
    owners.push(item);
  }
  return owners;
}
