import { EventEmitter, once } from 'node:events';
import { cpSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorsIn, scanPack } from '@kidnet/pack-builder';
import { fridgeItemSchema, fridgeServerMessageSchema, type FridgeServerMessage } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { AppContext } from '../src/context.js';
import { MAX_FRIDGE_ITEMS } from '../src/explore/fridge-store.js';
import { GazetteStore, MAX_PENDING_PER_CHILD } from '../src/explore/gazette-store.js';
import { SEED_ARTICLES } from '../src/explore/seed-gazette.js';
import { BEN, MAC, household } from './family.js';
import { onCleanup, tempDir, testApp } from './helpers.js';

const PACK_DIR = fileURLToPath(new URL('../../minisites/packs/explore-starter', import.meta.url));
const DAY = 24 * 60 * 60;

/** A household with the Explore module, plus the context its routes run with. */
async function home(env: NodeJS.ProcessEnv = {}) {
  let ctx!: AppContext;
  const app = await testApp(
    { KIDNET_DEV_SIM: '1', ...env },
    {
      extraRoutes: (_instance, context) => {
        ctx = context;
      },
    },
  );
  const family = await household(app);
  const patch = async (id: string, rules: object) => {
    const response = await family.parent.request('PUT', `/api/admin/profiles/${id}`, rules);
    expect(response.statusCode, response.body).toBe(200);
  };
  return { ...family, ctx, patch };
}

async function listen(app: FastifyInstance): Promise<number> {
  await app.listen({ host: '127.0.0.1', port: 0 });
  return (app.server.address() as AddressInfo).port;
}

/** One screen showing the fridge. Every message is checked against the shared protocol. */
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
  return { socket, received, next, closed, send: (message: unknown) => socket.send(JSON.stringify(message)) };
}

const PLACE = { posX: 100, posY: 80, rotationDeg: 5, zIndex: 1 };
const word = (text: string) => ({ type: 'add', kind: 'magnet_word', payload: { text, color: 'red' }, ...PLACE });

describe('/ws/fridge', () => {
  async function twoKids() {
    const family = await home();
    const port = await listen(family.app);
    const adaBrowser = await family.signIn(MAC.ipad, family.ada);
    const benBrowser = await family.signIn(MAC.tablet, family.ben, BEN.pin);
    const ada = openFridge(port, adaBrowser.cookie);
    const ben = openFridge(port, benBrowser.cookie);
    expect(await ada.next('snapshot')).toEqual({ type: 'snapshot', items: [] });
    await ben.next('snapshot');
    return { family, port, adaBrowser, benBrowser, adaSocket: ada, benSocket: ben };
  }

  it('keeps two devices in step through add, move, edit and delete', async () => {
    const { family, port, benBrowser, adaSocket, benSocket } = await twoKids();

    adaSocket.send({ type: 'add', kind: 'note', payload: { text: 'Hi Ben!', color: 'pink' }, ...PLACE });
    const added = await benSocket.next('upsert');
    expect(await adaSocket.next('upsert')).toEqual(added);
    expect(added.item).toMatchObject({
      authorProfileId: family.ada,
      kind: 'note',
      payload: { text: 'Hi Ben!', color: 'pink', authorName: 'Ada' },
      ...PLACE,
    });
    const { id } = added.item;

    benSocket.send({ type: 'move', id, posX: 400, posY: 300, rotationDeg: -10, zIndex: 7 });
    expect((await adaSocket.next('upsert')).item).toMatchObject({ id, posX: 400, posY: 300, rotationDeg: -10, zIndex: 7 });

    adaSocket.send({ type: 'edit', id, payload: { text: 'Hi again!', color: 'blue' } });
    await benSocket.next('upsert');
    expect((await benSocket.next('upsert')).item.payload).toMatchObject({ text: 'Hi again!', color: 'blue' });

    // A screen that opens later gets everything at once.
    const late = openFridge(port, benBrowser.cookie);
    expect((await late.next('snapshot')).items).toMatchObject([{ id, posX: 400, payload: { text: 'Hi again!' } }]);

    benSocket.send({ type: 'delete', id });
    for (const screen of [adaSocket, benSocket, late]) expect(await screen.next('delete')).toEqual({ type: 'delete', id });
    expect((await benBrowser.get('/api/fridge')).json()).toEqual({ items: [] });
  });

  it('lets a caregiver join in', async () => {
    const { family, port, adaSocket } = await twoKids();
    const parent = openFridge(port, family.parent.cookie);
    await parent.next('snapshot');
    parent.send(word('dinner'));
    expect((await adaSocket.next('upsert')).item).toMatchObject({
      authorProfileId: null,
      payload: { text: 'dinner', authorName: null },
    });
  });

  it('never lets one child rewrite words signed by another', async () => {
    const { adaSocket, benSocket } = await twoKids();
    adaSocket.send({ type: 'add', kind: 'note', payload: { text: 'I love Ben' }, ...PLACE });
    const { item } = await benSocket.next('upsert');
    benSocket.send({ type: 'edit', id: item.id, payload: { text: 'Something else' } });
    expect((await benSocket.next('error')).error.code).toBe('not_yours');
  });

  it('cleans text, clamps places and drops unknown payload fields', async () => {
    const { adaSocket } = await twoKids();
    adaSocket.send({
      type: 'add',
      kind: 'magnet_word',
      payload: { text: '  big\u202e\u0000\n  hug ', color: 'green', onclick: 'x', authorName: 'Mum' },
      posX: -50, posY: 99_999, rotationDeg: 720, zIndex: -3,
    });
    const { item } = await adaSocket.next('upsert');
    expect(item).toMatchObject({ posX: 0, posY: 640, rotationDeg: 180, zIndex: 0 });
    expect(item.payload).toEqual({ text: 'big hug', color: 'green', authorName: 'Ada' });
  });

  it('answers unusable messages with an error and stays open', async () => {
    const { adaSocket } = await twoKids();
    const refused = async (message: unknown) => {
      if (typeof message === 'string') adaSocket.socket.send(message);
      else adaSocket.send(message);
      return (await adaSocket.next('error')).error.code;
    };
    expect(await refused('not json')).toBe('invalid_json');
    expect(await refused({ type: 'explode' })).toBe('invalid_message');
    expect(await refused({ ...word('x'), posX: null })).toBe('invalid_message');
    expect(await refused(word('   '))).toBe('invalid_payload');
    expect(await refused(word('x'.repeat(25)))).toBe('invalid_payload');
    expect(await refused({ ...word('x'), payload: { text: 'x', color: 'url(x)' } })).toBe('invalid_payload');
    expect(await refused({ ...word('x'), kind: 'sticker', payload: { stickerKey: '../x' } })).toBe('invalid_payload');
    expect(await refused({ ...word('x'), payload: { text: 'x', junk: 'y'.repeat(5_000) } })).toBe('payload_too_large');
    expect(await refused({ ...word('x'), kind: 'creation_pin', payload: { creationId: 'nope' } })).toBe('creation_not_found');
    expect(await refused({ type: 'move', id: 'gone', ...PLACE })).toBe('fridge_item_not_found');
    expect(await refused({ type: 'delete', id: 'gone' })).toBe('fridge_item_not_found');
    adaSocket.send(word('fine'));
    await adaSocket.next('upsert');
  });

  it('holds a limited number of items', async () => {
    const { adaSocket, benSocket } = await twoKids();
    for (let i = 0; i < MAX_FRIDGE_ITEMS; i++) adaSocket.send(word(`w${i}`));
    let last;
    for (let i = 0; i < MAX_FRIDGE_ITEMS; i++) last = await benSocket.next('upsert');
    adaSocket.send(word('one more'));
    expect((await adaSocket.next('error')).error.code).toBe('fridge_full');
    adaSocket.send({ type: 'delete', id: last!.item.id });
    adaSocket.send(word('now it fits'));
    expect((await benSocket.next('upsert')).item.payload.text).toBe('now it fits');
  });

  it('slows down a runaway page', async () => {
    const { adaSocket } = await twoKids();
    for (let i = 0; i < 401; i++) adaSocket.send({ type: 'delete', id: 'gone' });
    const codes = new Set<string>();
    for (let i = 0; i < 401; i++) codes.add((await adaSocket.next('error')).error.code);
    expect(codes).toEqual(new Set(['fridge_item_not_found', 'slow_down']));
  });

  it('turns away anyone who may not be there', async () => {
    const family = await home();
    const port = await listen(family.app);
    const kid = await family.signIn(MAC.ipad, family.ada);

    expect(await openFridge(port).closed).toBe(4401);
    expect(await openFridge(port, 'kidnet_session=forged.token').closed).toBe(4401);

    await family.patch(family.ada, { enabledWings: ['learn'] });
    expect(await openFridge(port, kid.cookie).closed).toBe(4401);
    expect(await kid.outcome('GET', '/api/fridge')).toEqual([403, 'wing_disabled']);

    await family.patch(family.ada, { enabledWings: ['explore'] });
    await family.parent.post(`/api/admin/profiles/${family.ada}/pause`);
    expect(await openFridge(port, kid.cookie).closed).toBe(4401);
    expect(await kid.outcome('GET', '/api/fridge')).toEqual([403, 'paused']);
  });

  it('closes an open fridge when the rules change or the child signs out', async () => {
    const { family, benBrowser, adaSocket, benSocket } = await twoKids();
    await family.parent.post(`/api/admin/profiles/${family.ada}/pause`);
    expect(await adaSocket.closed).toBe(4401);
    expect(benSocket.socket.readyState).toBe(WebSocket.OPEN);
    await benBrowser.post('/api/auth/logout');
    expect(await benSocket.closed).toBe(4401);
  });

  it('coalesces rapid drag moves and flushes final coordinates on disconnect', async () => {
    const { family, adaSocket, benSocket } = await twoKids();
    adaSocket.send(word('magnet'));
    const { id } = (await benSocket.next('upsert')).item;

    // Rapid drag frames broadcast immediately to siblings without waiting for disk flush.
    for (let step = 1; step <= 5; step++) {
      adaSocket.send({ type: 'move', id, posX: 100 + step * 20, posY: 200 + step * 10, rotationDeg: step, zIndex: step });
      const live = await benSocket.next('upsert');
      expect(live.item).toMatchObject({ id, posX: 100 + step * 20, posY: 200 + step * 10 });
    }
    const readRow = () =>
      family.ctx.db
        .prepare<[string], { pos_x: number; pos_y: number; rotation_deg: number; z_index: number }>(
          'SELECT pos_x, pos_y, rotation_deg, z_index FROM fridge_items WHERE id = ?',
        )
        .get(id);
    // Rapid drag frames stay coalesced in memory instead of triggering 5 separate SQLite commits.
    expect(readRow()).toEqual({ pos_x: 100, pos_y: 80, rotation_deg: 5, z_index: 1 });
    // Disconnecting flushes the final coalesced coordinates to SQLite.
    adaSocket.socket.close();
    await adaSocket.closed;
    await expect.poll(readRow, { timeout: 2_000 }).toEqual({ pos_x: 200, pos_y: 250, rotation_deg: 5, z_index: 5 });
  });

  it('shuts down promptly with screens still open', async () => {
    const { family, adaSocket, benSocket } = await twoKids();
    await family.app.close();
    await Promise.all([adaSocket.closed, benSocket.closed]);
  });
});

describe('pinned creations', () => {
  it('shows only real creations, pinned by their maker', async () => {
    const family = await home();
    const port = await listen(family.app);
    const { db } = family.ctx;
    const isPinned = () => db.prepare('SELECT is_pinned_fridge FROM creations').pluck().get();
    db.prepare(
      `INSERT INTO creations (id, profile_id, studio_kind, title, data_path, created_at, updated_at)
       VALUES ('art/1', ?, 'paint', 'My Whale', 'x', 'now', 'now')`,
    ).run(family.ada);
    const kid = await family.signIn(MAC.ipad, family.ada);
    const sibling = await family.signIn(MAC.tablet, family.ben, BEN.pin);
    const adaSocket = openFridge(port, kid.cookie);
    const benSocket = openFridge(port, sibling.cookie);
    await Promise.all([adaSocket.next('snapshot'), benSocket.next('snapshot')]);
    const pin = { type: 'add', kind: 'creation_pin', payload: { creationId: 'art/1' }, ...PLACE };

    benSocket.send(pin);
    expect((await benSocket.next('error')).error.code).toBe('creation_not_found');
    adaSocket.send(pin);
    const thumbnailUrl = '/api/creations/art%2F1/thumbnail';
    expect((await benSocket.next('upsert')).item.payload).toEqual({
      creationId: 'art/1', title: 'My Whale', studioKind: 'paint', authorName: 'Ada', thumbnailUrl,
    });
    expect(isPinned()).toBe(1);

    const { items } = (await sibling.get('/api/fridge')).json();
    expect(items).toMatchObject([{ kind: 'creation_pin', authorName: 'Ada', thumbnailUrl }]);
    expect(fridgeItemSchema.safeParse(items[0]).success).toBe(true);

    benSocket.send({ type: 'delete', id: items[0].id });
    await adaSocket.next('delete');
    expect(isPinned()).toBe(0);

    // Deleting the creation takes it off the fridge too.
    adaSocket.send(pin);
    await adaSocket.next('upsert');
    await adaSocket.next('upsert');
    db.exec('DELETE FROM creations');
    expect((await kid.get('/api/fridge')).json()).toEqual({ items: [] });
  });
});

describe('/api/admin/fridge', () => {
  it('removes and clears items on every open screen, and logs it', async () => {
    const family = await home();
    const port = await listen(family.app);
    const kid = await family.signIn(MAC.ipad, family.ada);
    const screen = openFridge(port, kid.cookie);
    await screen.next('snapshot');
    const ids: string[] = [];
    for (const text of ['one', 'two', 'three']) {
      screen.send(word(text));
      ids.push((await screen.next('upsert')).item.id);
    }
    expect((await family.parent.get('/api/admin/fridge')).json().items).toMatchObject([
      { payload: { text: 'one' }, authorName: 'Ada' }, { payload: { text: 'two' } }, { payload: { text: 'three' } },
    ]);

    expect(await family.parent.outcome('DELETE', `/api/admin/fridge/${ids[1]}`)).toEqual([200, undefined]);
    expect(await screen.next('delete')).toEqual({ type: 'delete', id: ids[1] });
    expect(await family.parent.outcome('DELETE', `/api/admin/fridge/${ids[1]}`)).toEqual([404, 'fridge_item_not_found']);

    expect((await family.parent.post('/api/admin/fridge/clear')).json()).toEqual({ removed: 2 });
    const cleared = [await screen.next('delete'), await screen.next('delete')].map(({ id }) => id);
    expect(cleared.sort()).toEqual([ids[0], ids[2]].sort());

    const log = family.ctx.audit.page(2).entries;
    expect(log).toMatchObject([
      { action: 'fridge_cleared', actorRole: 'caregiver', detail: { count: 2 } },
      { action: 'fridge_item_removed', targetId: ids[1], detail: { kind: 'magnet_word', authorProfileId: family.ada } },
    ]);
  });

  it('is for caregivers only', async () => {
    const family = await home();
    const kid = await family.signIn(MAC.ipad, family.ada);
    for (const [method, url] of [
      ['GET', '/api/admin/fridge'], ['DELETE', '/api/admin/fridge/x'], ['POST', '/api/admin/fridge/clear'],
      ['GET', '/api/admin/gazette'], ['POST', '/api/admin/gazette/x/approve'],
      ['POST', '/api/admin/gazette/x/archive'], ['DELETE', '/api/admin/gazette/x'],
    ] as const) {
      expect(await kid.outcome(method, url), url).toEqual([403, 'caregiver_required']);
      expect(await family.browser(MAC.visitor).outcome(method, url), url).toEqual([401, 'unauthenticated']);
    }
  });
});

describe('the bundled Daily Acorn articles', () => {
  it('are plentiful, well formed and suitable for every age tier', () => {
    expect(SEED_ARTICLES.length).toBeGreaterThanOrEqual(24);
    expect(new Set(SEED_ARTICLES.map(({ id }) => id)).size).toBe(SEED_ARTICLES.length);
    for (const category of ['fun_fact', 'trivia', 'riddle', 'featured_article']) {
      const ages = SEED_ARTICLES.filter((article) => article.category === category).map(({ minAge }) => minAge);
      expect(ages.filter((age) => age === 4).length, category).toBeGreaterThan(1);
      expect(Math.max(...ages), category).toBe(13);
    }
    for (const { id, category, body, answer } of SEED_ARTICLES) {
      expect(body + (answer ?? ''), id).not.toMatch(/https?:|\/\//);
      if (category === 'riddle') expect(answer, id).toBeTruthy();
      if (category !== 'trivia') continue;
      const choices = body.split('\n').filter((line) => line.startsWith('- '));
      expect(choices, id).toHaveLength(3);
      expect(choices, id).toContain(`- ${answer!.split('\n')[0]}`);
    }
  });

  it('are added once, and never on top of what is there', async () => {
    const { ctx } = await home();
    const store = new GazetteStore(ctx.db, ctx.clock, ctx.systemConfig);
    expect(store.list()).toHaveLength(SEED_ARTICLES.length);
    expect(store.seed()).toBe(0);
    store.remove(SEED_ARTICLES[0]!.id);
    expect(store.seed()).toBe(0);
    expect(store.list()).toHaveLength(SEED_ARTICLES.length - 1);
  });
});

describe('/api/gazette', () => {
  const PARTS = ['featured', 'funFact', 'trivia', 'riddle'] as const;
  const idsOf = (edition: Record<string, { id: string }>) => PARTS.map((part) => edition[part]!.id);

  it('prints one edition a day, following the local date', async () => {
    const family = await home();
    const kid = await family.signIn(MAC.ipad, family.ada);
    const first = (await kid.get('/api/gazette')).json();
    expect(first).toMatchObject({ date: '2026-07-15', kidArticles: [], pendingCount: 0 });
    await family.advance(60 * 60);
    expect((await kid.get('/api/gazette')).json()).toEqual(first);

    await family.advance(DAY);
    const again = await family.signIn(MAC.ipad, family.ada);
    const second = (await again.get('/api/gazette')).json();
    expect(second).toMatchObject({ date: '2026-07-16', issueNumber: first.issueNumber + 1 });
    idsOf(second).forEach((id, i) => expect(id).not.toBe(idsOf(first)[i]));

    // 13:00 UTC on the 16th is already the 17th in Kiritimati.
    family.ctx.systemConfig.set('timezone', 'Pacific/Kiritimati');
    expect((await again.get('/api/gazette')).json().date).toBe('2026-07-17');
  });

  it('only prints what suits the child’s age tier', async () => {
    const { ctx, ada } = await home();
    const store = new GazetteStore(ctx.db, ctx.clock, ctx.systemConfig);
    const now = ctx.clock.now();
    const oldestSeen = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let day = 0;
    const clock = { ...ctx.clock, now: () => now + day * DAY * 1000 };
    const rolling = new GazetteStore(ctx.db, clock, ctx.systemConfig);
    for (; day < 30; day++) {
      for (const tier of [1, 2, 3, 4] as const) {
        const edition = rolling.edition(ada, tier);
        for (const part of PARTS) oldestSeen[tier] = Math.max(oldestSeen[tier], edition[part]!.minAge);
      }
    }
    expect(oldestSeen).toEqual({ 1: 4, 2: 7, 3: 10, 4: 13 });
    expect(store.edition(ada, 1).featured).not.toBeNull();
  });

  it('is closed without a sign-in, time or the Explore Wing', async () => {
    const family = await home();
    expect(await family.browser(MAC.visitor).outcome('GET', '/api/gazette')).toEqual([401, 'unauthenticated']);
    expect(await family.parent.outcome('GET', '/api/gazette')).toEqual([403, 'child_required']);
    const kid = await family.signIn(MAC.ipad, family.ada);
    const story = { title: 'My day', body: 'It was a very good day.' };
    await family.patch(family.ada, { enabledWings: ['play'] });
    expect(await kid.outcome('GET', '/api/gazette')).toEqual([403, 'wing_disabled']);
    expect(await kid.outcome('POST', '/api/gazette/submissions', story)).toEqual([403, 'wing_disabled']);
    await family.patch(family.ada, { enabledWings: ['explore'], schedule: { wed: [] } });
    expect(await kid.outcome('GET', '/api/gazette')).toEqual([403, 'locked_schedule']);
    expect(await kid.outcome('POST', '/api/gazette/submissions', story)).toEqual([403, 'locked_schedule']);
  });

  it('prints a child’s story only while a caregiver allows it', async () => {
    const family = await home();
    const ada = await family.signIn(MAC.ipad, family.ada);
    const ben = await family.signIn(MAC.tablet, family.ben, BEN.pin);
    const printed = async () => (await ben.get('/api/gazette')).json().kidArticles;

    const sent = await ada.post('/api/gazette/submissions', {
      title: '  Our\n cat ', body: 'She sleeps\u0000 a lot.\n\n\n\nThe end.', status: 'published', authorLabel: 'Ben',
    });
    expect(sent.statusCode).toBe(201);
    const { article } = sent.json();
    expect(article).toMatchObject({
      category: 'kid_submission', title: 'Our cat', bodyMd: 'She sleeps a lot.\n\nThe end.',
      status: 'pending', authorLabel: 'Ada', authorProfileId: family.ada, issueDate: '2026-07-15',
    });
    expect(await printed()).toEqual([]);
    expect((await ben.get('/api/gazette')).body).not.toContain('Our cat');
    expect((await ada.get('/api/gazette')).json()).toMatchObject({ kidArticles: [], pendingCount: 1 });

    const pending = async () => (await family.parent.get('/api/admin/gazette?status=pending')).json().articles;
    expect(await pending()).toEqual([article]);
    const act = (path: string) => family.parent.post(`/api/admin/gazette/${article.id}/${path}`);
    expect((await act('approve')).json().article.status).toBe('published');
    expect(await pending()).toEqual([]);
    expect(await printed()).toMatchObject([{ id: article.id, title: 'Our cat', authorLabel: 'Ada' }]);

    expect((await act('archive')).json().article.status).toBe('archived');
    expect(await printed()).toEqual([]);
    expect((await family.parent.get('/api/admin/gazette?status=archived')).json().articles).toHaveLength(1);

    const url = `/api/admin/gazette/${article.id}`;
    expect(await family.parent.outcome('DELETE', url)).toEqual([200, undefined]);
    expect(await family.parent.outcome('DELETE', url)).toEqual([404, 'article_not_found']);
    expect(await family.parent.outcome('POST', `${url}/approve`)).toEqual([404, 'article_not_found']);
    expect(await family.parent.outcome('GET', '/api/admin/gazette?status=secret')).toEqual([400, 'bad_request']);
    expect(family.ctx.audit.page(3).entries.map(({ action, targetId }) => [action, targetId])).toEqual([
      ['gazette_deleted', article.id], ['gazette_archived', article.id], ['gazette_approved', article.id],
    ]);
  });

  it('refuses stories that are empty, too long or too many', async () => {
    const family = await home();
    const kid = await family.signIn(MAC.ipad, family.ada);
    const send = (title: string, body: string) => kid.outcome('POST', '/api/gazette/submissions', { title, body });
    const body = 'Once upon a time.';
    expect(await send('\u200b \u200b', body)).toEqual([400, 'bad_request']);
    expect(await send('x'.repeat(81), body)).toEqual([400, 'bad_request']);
    expect(await send('Title', 'short')).toEqual([400, 'bad_request']);
    expect(await send('Title', 'x'.repeat(2_001))).toEqual([400, 'bad_request']);
    for (let i = 0; i < MAX_PENDING_PER_CHILD; i++) expect((await send(`Story ${i}`, body))[0]).toBe(201);
    expect(await send('One more', body)).toEqual([429, 'too_many_pending']);
  });
});

describe('the explore-starter pack', () => {
  const SLUGS = [
    'daily-acorn', 'family-fridge', 'offline-atlas', 'pocket-museum-dinosaurs', 'pocket-museum-ocean', 'pocket-museum-space', 'world-atlas-pro',
  ];

  it('passes the pack-builder scan without a single external URL', async () => {
    const { manifest, issues } = await scanPack(PACK_DIR);
    expect(errorsIn(issues)).toEqual([]);
    expect(issues).toEqual([]);
    expect(manifest?.pack).toMatchObject({ slug: 'explore-starter', license: 'MIT' });
    expect(manifest?.items.map(({ slug }) => slug).sort()).toEqual(SLUGS);
    for (const item of manifest!.items) {
      expect(item).toMatchObject({ wing: 'explore', accessLevelDefault: 'guided', offlineVerified: true });
      expect(item.thumbnail).toMatch(/\.svg$/);
    }
  });

  it('installs, and every page it needs opens for a child', async () => {
    const packs = tempDir();
    cpSync(PACK_DIR, join(packs, 'explore-starter'), { recursive: true });
    const family = await home({ KIDNET_PACKS_DIR: packs });
    // Loaded at startup; registering it again changes nothing.
    family.ctx.registry.registerPack(join(packs, 'explore-starter'));
    const kid = await family.signIn(MAC.ipad, family.ada);
    const { items } = (await kid.get('/api/catalog?wing=explore')).json();
    expect(items.map(({ slug }: { slug: string }) => slug).sort()).toEqual(SLUGS);

    for (const { slug, entryPath, thumbnailPath } of items) {
      const base = `/apps/${slug}/`;
      expect((await kid.get(base + thumbnailPath)).headers['content-type'], slug).toBe('image/svg+xml');
      const page = await kid.get(base + entryPath);
      expect(page.statusCode, slug).toBe(200);
      const links = [...page.body.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]!);
      expect(links.length, slug).toBe(3);
      for (const link of links) {
        const { pathname } = new URL(link, `http://kid.net${base}${entryPath}`);
        const file = await kid.get(pathname);
        expect(file.statusCode, pathname).toBe(200);
        for (const [, path] of file.body.matchAll(/^import .* from '([^']+)';$/gm)) {
          const imported = new URL(path!, `http://kid.net${pathname}`).pathname;
          expect((await kid.get(imported)).statusCode, imported).toBe(200);
        }
      }
    }
  });

  it('lets a parent close one site together with its API', async () => {
    const packs = tempDir();
    cpSync(PACK_DIR, join(packs, 'explore-starter'), { recursive: true });
    const family = await home({ KIDNET_PACKS_DIR: packs });
    const kid = await family.signIn(MAC.ipad, family.ada);
    family.ctx.db.prepare("UPDATE content_items SET is_enabled_global = 0 WHERE slug = 'family-fridge'").run();
    expect(await kid.outcome('GET', '/api/fridge')).toEqual([403, 'global_disabled']);
    expect(await kid.outcome('GET', '/api/gazette')).toEqual([200, undefined]);
  });

  it('serves all World Atlas Pro modules to older kids while keeping Tier 1 on the junior atlas', async () => {
    const packs = tempDir();
    cpSync(PACK_DIR, join(packs, 'explore-starter'), { recursive: true });
    const family = await home({ KIDNET_PACKS_DIR: packs });
    await family.patch(family.ada, { ageTier: 1 });
    const junior = await family.signIn(MAC.ipad, family.ada);
    const older = await family.signIn(MAC.tablet, family.ben, BEN.pin);

    expect((await junior.get('/apps/offline-atlas/atlas/index.html')).statusCode).toBe(200);
    expect(await junior.outcome('GET', '/apps/world-atlas-pro/atlas-pro/index.html')).toEqual([403, 'age_gated']);

    for (const file of ['index.html', 'atlas-pro.css', 'atlas-pro.js', 'geo-data.js', 'countries-data.js', 'flags.js', 'map-engine.js', 'games.js', 'thumb.svg']) {
      expect((await older.get(`/apps/world-atlas-pro/atlas-pro/${file}`)).statusCode, file).toBe(200);
    }
  });
});

it('runs without the simulator', async () => {
  const app = await testApp({});
  const response = await app.inject('/api/gazette');
  expect(response.statusCode).toBe(401);
});
