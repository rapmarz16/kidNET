import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { EventEmitter, once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { errorsIn, loadSources, scanPack } from '@kidnet/pack-builder';
import { fridgeServerMessageSchema, type FridgeServerMessage } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { AppContext } from '../src/context.js';
import { addContent } from './content.js';
import { BEN, MAC, household } from './family.js';
import { onCleanup, tempDir, testApp } from './helpers.js';

const BUILTIN_PACKS_DIR = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const STAGE_SCRIPT = fileURLToPath(new URL('../../../scripts/stage-builtin-packs.mjs', import.meta.url));
const PLAY_SOURCES = fileURLToPath(new URL('../../../tools/pack-builder/play-sources.lock.json', import.meta.url));
const GEO_SOURCES = fileURLToPath(new URL('../../../tools/pack-builder/geo-sources.lock.json', import.meta.url));
const BUILTIN_PACK_SLUGS = [
  'create-studios',
  'explore-starter',
  'play-arcade',
  'play-starter',
  'worlds-3d-play',
  'labs-3d-learn',
  'learn-academy',
  'play-deluxe',
  'play-favorites',
  'geo-explorer',
] as const;

function tinyPng(): string {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(2, 4);
  header.set([8, 2], 8);
  const bytes = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc((2 * 3 + 1) * 2, 0x7f))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

async function setupHome() {
  let ctx!: AppContext;
  const app = await testApp(
    { KIDNET_DEV_SIM: '1' },
    {
      extraRoutes: (_instance, context) => {
        ctx = context;
      },
    },
  );
  const family = await household(app);
  await app.listen({ host: '127.0.0.1', port: 0 });
  const port = (app.server.address() as AddressInfo).port;
  const ada = await family.signIn(MAC.ipad, family.ada);
  const ben = await family.signIn(MAC.tablet, family.ben, BEN.pin);
  return { ...family, ctx, port, ada, ben, adaId: family.ada, benId: family.ben };
}

function openFridge(port: number, cookie?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/fridge`, { headers: cookie ? { cookie } : {} });
  onCleanup(() => socket.terminate());
  const inbox = new EventEmitter();
  const received: FridgeServerMessage[] = [];
  socket.on('message', (data) => {
    received.push(fridgeServerMessageSchema.parse(JSON.parse(String(data))));
    inbox.emit('message');
  });
  const closed = new Promise<number>((resolve) => socket.on('close', resolve));
  const next = async <T extends FridgeServerMessage['type']>(type: T) => {
    for (;;) {
      const index = received.findIndex((message) => message.type === type);
      if (index >= 0) return received.splice(index, 1)[0] as Extract<FridgeServerMessage, { type: T }>;
      await once(inbox, 'message');
    }
  };
  return { socket, next, closed, send: (message: unknown) => socket.send(JSON.stringify(message)) };
}

async function openArcade(port: number, roomId: string, cookie?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/arcade/${roomId}`, { headers: cookie ? { cookie } : {} });
  onCleanup(() => socket.terminate());
  const closed = new Promise<number>((resolve) => socket.on('close', resolve));
  await once(socket, 'open');
  return { socket, closed };
}

describe('Create <-> Family Fridge cross-module integration', () => {
  it('syncs pin, rename, Fridge delete, unpin, and child/caregiver deletion live over /ws/fridge', async () => {
    const { ctx, port, ada, ben, parent, adaId } = await setupHome();
    const isPinned = (id: string) =>
      ctx.db.prepare('SELECT is_pinned_fridge FROM creations WHERE id = ?').pluck().get(id);

    const screen = openFridge(port, ben.cookie);
    expect(await screen.next('snapshot')).toEqual({ type: 'snapshot', items: [] });

    // 1. Create a painting with thumbnail; sibling cannot read thumbnail before pin.
    const made = (
      await ada.post('/api/creations', {
        studioKind: 'paint',
        title: 'Starry Cat',
        data: { marks: [] },
        thumbnail: tinyPng(),
      })
    ).json();
    expect(await ben.outcome('GET', `/api/creations/${made.id}/thumbnail`)).toEqual([404, 'creation_not_found']);

    // 2. Pin from Create Wing -> live WS upsert broadcast -> sibling thumbnail succeeds.
    expect((await ada.post(`/api/creations/${made.id}/pin`)).json()).toMatchObject({ isPinnedFridge: true });
    const pinned = await screen.next('upsert');
    expect(pinned.item).toMatchObject({
      authorProfileId: adaId,
      kind: 'creation_pin',
      payload: {
        creationId: made.id,
        title: 'Starry Cat',
        studioKind: 'paint',
        authorName: 'Ada',
        thumbnailUrl: `/api/creations/${encodeURIComponent(made.id)}/thumbnail`,
      },
    });
    expect(pinned.item.posX).toBeGreaterThanOrEqual(250);
    expect(pinned.item.posX).toBeLessThanOrEqual(750);
    expect(pinned.item.posY).toBeGreaterThanOrEqual(160);
    expect(pinned.item.posY).toBeLessThanOrEqual(480);
    expect((await ben.get(`/api/creations/${made.id}/thumbnail`)).statusCode).toBe(200);

    // 3. Rename creation -> live WS upsert broadcast with updated title.
    await ada.request('PUT', `/api/creations/${made.id}`, { title: 'Cosmic Cat' });
    const renamed = await screen.next('upsert');
    expect(renamed.item.id).toBe(pinned.item.id);
    expect(renamed.item.payload).toMatchObject({ creationId: made.id, title: 'Cosmic Cat', studioKind: 'paint' });

    // 4. Delete creation_pin from /ws/fridge -> resets is_pinned_fridge = 0 -> sibling loses thumbnail access.
    screen.send({ type: 'delete', id: pinned.item.id });
    expect(await screen.next('delete')).toEqual({ type: 'delete', id: pinned.item.id });
    expect(isPinned(made.id)).toBe(0);
    expect(await ben.outcome('GET', `/api/creations/${made.id}/thumbnail`)).toEqual([404, 'creation_not_found']);

    // 5. Re-pin and unpin from Create Wing -> live WS delete broadcast + sibling loses thumbnail access.
    await ada.post(`/api/creations/${made.id}/pin`);
    const repinned = await screen.next('upsert');
    expect((await ben.get(`/api/creations/${made.id}/thumbnail`)).statusCode).toBe(200);
    await ada.request('DELETE', `/api/creations/${made.id}/pin`);
    expect(await screen.next('delete')).toEqual({ type: 'delete', id: repinned.item.id });
    expect(isPinned(made.id)).toBe(0);
    expect(await ben.outcome('GET', `/api/creations/${made.id}/thumbnail`)).toEqual([404, 'creation_not_found']);

    // 6. Re-pin and delete from caregiver Fridge admin (single delete and clear) -> resets is_pinned_fridge = 0.
    await ada.post(`/api/creations/${made.id}/pin`);
    const adminPin = await screen.next('upsert');
    expect((await parent.request('DELETE', `/api/admin/fridge/${adminPin.item.id}`)).statusCode).toBe(200);
    expect(await screen.next('delete')).toEqual({ type: 'delete', id: adminPin.item.id });
    expect(isPinned(made.id)).toBe(0);
    expect(await ben.outcome('GET', `/api/creations/${made.id}/thumbnail`)).toEqual([404, 'creation_not_found']);

    await ada.post(`/api/creations/${made.id}/pin`);
    const clearPin = await screen.next('upsert');
    expect((await parent.post('/api/admin/fridge/clear')).json()).toEqual({ removed: 1 });
    expect(await screen.next('delete')).toEqual({ type: 'delete', id: clearPin.item.id });
    expect(isPinned(made.id)).toBe(0);
    expect(await ben.outcome('GET', `/api/creations/${made.id}/thumbnail`)).toEqual([404, 'creation_not_found']);

    // 7. Re-pin and delete creation as child -> clears Fridge pin with live WS delete broadcast.
    await ada.post(`/api/creations/${made.id}/pin`);
    const childDeletePin = await screen.next('upsert');
    expect((await ada.request('DELETE', `/api/creations/${made.id}`)).statusCode).toBe(200);
    expect(await screen.next('delete')).toEqual({ type: 'delete', id: childDeletePin.item.id });

    // 8. Second creation pinned, then deleted by caregiver -> clears Fridge pin with live WS delete broadcast.
    const made2 = (
      await ada.post('/api/creations', {
        studioKind: 'comic',
        title: 'Zap Hero',
        data: { layout: 4, panels: [] },
        thumbnail: tinyPng(),
      })
    ).json();
    await ada.post(`/api/creations/${made2.id}/pin`);
    const parentDeletePin = await screen.next('upsert');
    expect((await parent.request('DELETE', `/api/admin/creations/${made2.id}`)).statusCode).toBe(200);
    expect(await screen.next('delete')).toEqual({ type: 'delete', id: parentDeletePin.item.id });
    expect((await ben.get('/api/fridge')).json()).toEqual({ items: [] });
  });
});

describe('Phase 5 WebSocket enforcement & policy revocation', () => {
  it('closes /ws/fridge with 4401 when quota runs out, pause-all fires, or item is blocked/disabled', async () => {
    const { ctx, port, ada, ben, parent, adaId, benId, advance } = await setupHome();
    addContent(ctx.db, 'family-fridge', { wing: 'explore' });

    // Pause-all closes both connected children immediately.
    const a1 = openFridge(port, ada.cookie);
    const b1 = openFridge(port, ben.cookie);
    await Promise.all([a1.next('snapshot'), b1.next('snapshot')]);
    await parent.post('/api/admin/pause-all');
    expect(await Promise.all([a1.closed, b1.closed])).toEqual([4401, 4401]);
    await parent.post(`/api/admin/profiles/${adaId}/resume`);
    await parent.post(`/api/admin/profiles/${benId}/resume`);

    // Per-child override block immediately closes that child's /ws/fridge socket.
    const a2 = openFridge(port, ada.cookie);
    const b2 = openFridge(port, ben.cookie);
    await Promise.all([a2.next('snapshot'), b2.next('snapshot')]);
    await parent.request('PUT', '/api/admin/overrides', {
      profileId: adaId,
      contentId: 'family-fridge',
      decision: 'block',
    });
    expect(await a2.closed).toBe(4401);
    expect(b2.socket.readyState).toBe(WebSocket.OPEN);

    // Global disable immediately closes remaining open /ws/fridge socket.
    await parent.request('PATCH', '/api/admin/content/family-fridge', { isEnabledGlobal: false });
    expect(await b2.closed).toBe(4401);

    // Re-enable and exhaust quota via standalone /ws/fridge activity -> closes 4401.
    await parent.request('PATCH', '/api/admin/content/family-fridge', { isEnabledGlobal: true });
    await parent.request('DELETE', `/api/admin/overrides?profileId=${adaId}&contentId=family-fridge`);
    await parent.request('PUT', `/api/admin/profiles/${adaId}`, { dailyQuotaWeekdayMinutes: 2 });
    const a3 = openFridge(port, ada.cookie);
    await a3.next('snapshot');
    for (let i = 0; i < 3; i++) {
      a3.send({ type: 'add', kind: 'magnet_word', payload: { text: `w${i}`, color: 'blue' }, posX: 100, posY: 100, rotationDeg: 0, zIndex: 1 });
      await advance(50);
    }
    expect(await a3.closed).toBe(4401);
  });

  it('closes /ws/arcade/:roomId with 4401 on pause-all, per-child block, and global disable', async () => {
    const { ctx, port, ada, ben, parent, adaId, benId } = await setupHome();
    addContent(ctx.db, 'four-in-a-row', { wing: 'play' });

    const roomId = (await ada.post('/api/arcade/rooms', { game: 'four_in_a_row' })).json().room.roomId as string;
    const a1 = await openArcade(port, roomId, ada.cookie);
    const b1 = await openArcade(port, roomId, ben.cookie);
    await parent.post('/api/admin/pause-all');
    expect(await Promise.all([a1.closed, b1.closed])).toEqual([4401, 4401]);
    await parent.post(`/api/admin/profiles/${adaId}/resume`);
    await parent.post(`/api/admin/profiles/${benId}/resume`);

    const room2 = (await ada.post('/api/arcade/rooms', { game: 'four_in_a_row' })).json().room.roomId as string;
    const a2 = await openArcade(port, room2, ada.cookie);
    const b2 = await openArcade(port, room2, ben.cookie);
    await parent.request('PUT', '/api/admin/overrides', {
      profileId: adaId,
      contentId: 'four-in-a-row',
      decision: 'block',
    });
    expect(await a2.closed).toBe(4401);
    expect(b2.socket.readyState).toBe(WebSocket.OPEN);

    await parent.request('PATCH', '/api/admin/content/four-in-a-row', { isEnabledGlobal: false });
    expect(await b2.closed).toBe(4401);
  });
});

describe('all 10 built-in packs offline hygiene & staging', () => {
  it.each(BUILTIN_PACK_SLUGS)('%s passes scanPack with 0 errors and 0 external URLs', async (slug) => {
    const { manifest, issues } = await scanPack(join(BUILTIN_PACKS_DIR, slug));
    expect(manifest?.pack.slug).toBe(slug);
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter((issue) => issue.code === 'external-url')).toEqual([]);
  });

  it('has 0 global slug collisions across all 10 built-in packs and all 3 source locks', async () => {
    const seen = new Map<string, string>();
    const collisions: string[] = [];
    const record = (slug: string, source: string) => {
      const prior = seen.get(slug);
      if (prior) collisions.push(`${slug} (${prior} vs ${source})`);
      else seen.set(slug, source);
    };

    let builtinItems = 0;
    for (const packSlug of BUILTIN_PACK_SLUGS) {
      const { manifest } = await scanPack(join(BUILTIN_PACKS_DIR, packSlug));
      expect(manifest).not.toBeNull();
      for (const item of manifest!.items) {
        builtinItems++;
        record(item.slug, packSlug);
      }
    }
    expect(builtinItems).toBe(75);

    for (const source of await loadSources()) record(source.slug, 'sources.lock.json');
    for (const source of await loadSources(PLAY_SOURCES)) record(source.slug, 'play-sources.lock.json');
    const geoLock = JSON.parse(readFileSync(GEO_SOURCES, 'utf8')) as { sources: Array<{ slug: string }> };
    for (const source of geoLock.sources) record(source.slug, 'geo-sources.lock.json');
    expect(collisions).toEqual([]);
  });

  it('stage-builtin-packs.mjs syncs all 10 built-in packs idempotently without removing user packs', () => {
    const target = join(tempDir(), 'packs');
    const customDir = join(target, 'family-custom-pack');
    mkdirSync(customDir, { recursive: true });
    writeFileSync(join(customDir, 'keep.txt'), 'mine');

    const run = () => spawnSync(process.execPath, [STAGE_SCRIPT, target], { encoding: 'utf8' });
    const first = run();
    expect(first.status, first.stderr).toBe(0);
    for (const slug of BUILTIN_PACK_SLUGS) {
      expect(existsSync(join(target, slug, 'manifest.json')), slug).toBe(true);
    }
    expect(readFileSync(join(customDir, 'keep.txt'), 'utf8')).toBe('mine');

    // Second run replaces stale files inside built-in packs while keeping user packs intact.
    const stale = join(target, 'create-studios', 'stale.txt');
    writeFileSync(stale, 'old');
    const second = run();
    expect(second.status, second.stderr).toBe(0);
    expect(existsSync(stale)).toBe(false);
    expect(readFileSync(join(customDir, 'keep.txt'), 'utf8')).toBe('mine');
  });
});
