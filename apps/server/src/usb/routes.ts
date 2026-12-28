import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import { WINGS, manifestItemSchema } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { registerCaregiverRoutes } from '../admin/scope.js';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { mimeType } from '../proxy/pack-files.js';
import { diskSpace } from '../storage.js';
import { MAX_BYO_FILES, inspectByo, installByo, requireGameFile } from './byo.js';
import { DRIVE_ID, UsbDrives, type UsbDrive } from './drives.js';
import { detectKind, listFolder, resolveOnDrive } from './files.js';
import { inspectKidpack, installKidpack } from './kidpack.js';
import { BYO_EXTENSIONS, PREVIEW_DATA_CSP, PREVIEW_SHELL_CSP, previewAsset, previewPage } from './runtimes.js';
import { createQueue } from './staging.js';
import { inspectZim, installZim } from './zim.js';

const drive = z.string().regex(DRIVE_ID, 'must be a drive id');
const path = z.string().max(1_000);
const location = z.object({ drive, path });
const packRequest = location.extend({ allowPersonalNonCommercial: z.boolean().default(false) });

const { shape } = manifestItemSchema;
/** The rules every catalog item follows, which the parent chooses during import. */
const itemRules = {
  title: shape.title,
  minAge: shape.minAge,
  maxAge: shape.maxAge,
  ageTiers: shape.ageTiers,
  accessLevelDefault: shape.accessLevelDefault,
};
const agesInOrder = ({ minAge, maxAge }: { minAge: number; maxAge: number }) => maxAge >= minAge;
const AGES_MESSAGE = { path: ['maxAge'], message: 'maxAge must be >= minAge' };
/** An empty form field means the same as a missing one. */
const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((value) => value || undefined);

const zimRequest = location
  .extend({
    ...itemRules,
    summary: optionalText(500),
    license: optionalText(200),
    attribution: optionalText(500),
  })
  .refine(agesInOrder, AGES_MESSAGE);

const byoRequest = z.object({
  drive,
  items: z
    .array(
      z
        .object({
          ...itemRules,
          path,
          wing: z.enum(WINGS).default('play'),
          genre: z.string().trim().min(1).max(40).nullish(),
          inputModes: shape.inputModes,
        })
        .refine(agesInOrder, AGES_MESSAGE),
    )
    .min(1)
    .max(MAX_BYO_FILES)
    .refine((items) => new Set(items.map((item) => item.path)).size === items.length, 'the same file is listed twice'),
});

/** What reading a file says when its drive has been pulled out. */
const UNPLUGGED = new Set(['ENOENT', 'EIO', 'ENXIO', 'ENODEV', 'ESTALE']);

/** `/api/admin/usb`: everything a parent can do with a USB drive. Drives are only ever read. */
export function registerUsbModule(app: FastifyInstance, ctx: AppContext): void {
  const drives = new UsbDrives(ctx);
  const queue = createQueue();
  const oneAtATime = <T>(task: () => Promise<T>): Promise<T> =>
    queue(task).catch((error: unknown) => {
      if (!UNPLUGGED.has(String((error as NodeJS.ErrnoException | null)?.code))) throw error;
      throw new ApiError(409, 'usb_read_failed', 'The USB drive stopped answering. Plug it in and try again', {
        cause: error,
      });
    });

  /** The file at `path`, which must have the given kind. */
  const fileOf = async (from: UsbDrive, filePath: string, kind: 'kidpack' | 'zim') => {
    const { absolute, stats } = await resolveOnDrive(from.mountPath, filePath);
    if (!stats.isFile() || detectKind(filePath) !== kind) {
      throw new ApiError(400, 'unsupported_file', `Choose a .${kind} file`);
    }
    return { absolute, path: filePath, sizeBytes: stats.size };
  };

  registerCaregiverRoutes(app, ctx, '/api/admin/usb', (admin, record) => {
    admin.get('/drives', () => {
      const { freeBytes, totalBytes } = diskSpace(ctx.config.packsDir);
      return { drives: drives.list(), storage: { packsFreeBytes: freeBytes, packsTotalBytes: totalBytes } };
    });

    admin.get('/browse', async (request) => {
      const query = location.extend({ path: path.default('') }).parse(request.query);
      const from = drives.require(query.drive);
      return { drive: from.id, path: query.path, entries: await listFolder(from.mountPath, query.path) };
    });

    admin.post('/inspect', async (request) => {
      const body = packRequest.parse(request.body);
      const from = drives.require(body.drive);
      const at = { drive: from.id, path: body.path };
      const { stats } = await resolveOnDrive(from.mountPath, body.path);
      const kind = stats.isDirectory() ? null : detectKind(body.path);
      if (kind === 'kidpack') {
        const file = await fileOf(from, body.path, kind);
        const report = await oneAtATime(() => inspectKidpack(ctx, file, body.allowPersonalNonCommercial));
        return { kind, ...at, ...report };
      }
      if (kind === 'zim') {
        return { kind, ...at, ...(await inspectZim(ctx, await fileOf(from, body.path, kind))) };
      }
      return { kind: 'byo', ...at, ...(await inspectByo(ctx, from, body.path, stats.isDirectory())) };
    });

    admin.get('/preview', async (request, reply) => {
      const query = location.parse(request.query);
      const game = await requireGameFile(drives.require(query.drive), query.path);
      return reply
        .header('content-security-policy', PREVIEW_DATA_CSP)
        .header('content-disposition', 'attachment')
        .header('x-content-type-options', 'nosniff')
        .header('content-length', game.sizeBytes)
        .type(mimeType(game.path))
        .send(createReadStream(game.absolute));
    });

    admin.get('/preview-shell/:ext', async (request, reply) => {
      const { ext } = z.object({ ext: z.enum(BYO_EXTENSIONS) }).parse(request.params);
      const query = location.parse(request.query);
      const game = await requireGameFile(drives.require(query.drive), query.path);
      if (game.extension !== ext) throw new ApiError(400, 'unsupported_file', `That is not a .${ext} file`);
      return reply
        .header('content-security-policy', PREVIEW_SHELL_CSP)
        .header('x-content-type-options', 'nosniff')
        .type('text/html; charset=utf-8')
        .send(await previewPage(ctx.config.packsDir, ext, basename(query.path)));
    });

    /** Scripts, styles and engines for the page above. */
    admin.get('/preview-runtime/*', async (request, reply) => {
      const name = (request.params as { '*': string })['*'];
      const asset = await previewAsset(ctx.config.packsDir, name);
      reply
        .header('content-security-policy', PREVIEW_DATA_CSP)
        .header('x-content-type-options', 'nosniff')
        .type(mimeType(name));
      if (typeof asset === 'string') return reply.send(asset);
      return reply.header('content-length', asset.size).send(createReadStream(asset.absolute));
    });

    admin.post('/install/kidpack', async (request) => {
      const body = packRequest.parse(request.body);
      const file = await fileOf(drives.require(body.drive), body.path, 'kidpack');
      const installed = await oneAtATime(() => installKidpack(ctx, file, body.allowPersonalNonCommercial));
      record(request, {
        action: 'usb_kidpack_installed',
        target: ['pack', installed.packId],
        detail: { slug: installed.slug, itemCount: installed.itemCount, file: body.path },
      });
      return installed;
    });

    admin.post('/install/zim', async (request) => {
      const { drive: driveId, path: filePath, ...metadata } = zimRequest.parse(request.body);
      const file = await fileOf(drives.require(driveId), filePath, 'zim');
      const installed = await oneAtATime(() => installZim(ctx, file, metadata));
      record(request, {
        action: 'usb_zim_installed',
        target: ['pack', installed.packId],
        detail: { slug: installed.slug, zimId: installed.zimId, kiwixReloaded: installed.kiwixReloaded, file: filePath },
      });
      return installed;
    });

    admin.post('/install/byo', async (request) => {
      const body = byoRequest.parse(request.body);
      const from = drives.require(body.drive);
      const installed = await oneAtATime(() => installByo(ctx, from, body.items));
      record(request, {
        action: 'usb_byo_installed',
        target: ['pack', installed.packId],
        detail: {
          slug: installed.slug,
          packs: installed.packs.map((pack) => pack.slug),
          installedCount: installed.installedCount,
        },
      });
      return installed;
    });

    admin.post('/eject', async (request) => {
      const from = drives.require(z.object({ drive }).parse(request.body).drive);
      // Waits for a running import, which still needs the drive.
      const commandRan = await oneAtATime(() => drives.eject(from));
      record(request, { action: 'usb_ejected', target: ['usb_drive', from.id], detail: { commandRan } });
      return { ok: true, drive: from.id, ejected: true, commandRan };
    });
  });
}
