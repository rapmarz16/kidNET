import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanitizeHtml } from '../src/content/stories.js';
import { MAC, household } from './family.js';
import { tempDir, testApp } from './helpers.js';
import { manifestItem, writePack } from './packs.js';

const story = (slug: string, fields = {}) =>
  manifestItem(slug, { type: 'story_book', genre: 'literacy', entryPath: `stories/${slug}.json`, ...fields });

async function shelf() {
  const packsDir = join(tempDir(), 'packs');
  writePack(
    packsDir,
    'books',
    [
      story('rabbit'),
      story('grown-up', { minAge: 13, ageTiers: [4], accessLevelDefault: 'expanded' }),
      story('plain', { entryPath: 'stories/plain.txt', tags: ['reading-level-early'] }),
      story('broken'),
      manifestItem('game'),
    ],
    {
      'stories/rabbit.json': JSON.stringify({
        title: 'The Rabbit',
        author: 'Beatrix',
        readingLevel: 'Level 2',
        chapters: [
          { title: 'One', html: '<h2 onclick="x()">Hop</h2><script>bad()</script><img src="../art/r 1.png" alt="A &quot;rabbit&quot;">' },
          { text: 'First <b>.\n\nSecond.' },
        ],
      }),
      'stories/grown-up.json': JSON.stringify({ chapters: [{ text: 'secret' }] }),
      'stories/plain.txt': 'Once upon a time.',
      'stories/broken.json': '{"chapters": []}',
    },
  );
  const app = await testApp({ KIDNET_DEV_SIM: '1', KIDNET_PACKS_DIR: packsDir });
  const home = await household(app);
  return { ...home, child: await home.signIn(MAC.ipad, home.ada) };
}

describe('Story Reader', () => {
  it('returns safe chapters with a reading level', async () => {
    const { child } = await shelf();
    expect((await child.get('/api/stories/rabbit')).json()).toMatchObject({
      slug: 'rabbit',
      wing: 'learn',
      title: 'The Rabbit',
      author: 'Beatrix',
      readingLevel: 'Level 2',
      bookmark: null,
      chapters: [
        { index: 0, title: 'One', html: '<h2>Hop</h2><img src="/apps/rabbit/art/r%201.png" alt="A &quot;rabbit&quot;">' },
        { index: 1, title: 'Chapter 2', html: '<p>First &lt;b&gt;.</p>\n<p>Second.</p>' },
      ],
    });
    expect((await child.get('/api/stories/plain')).json()).toMatchObject({
      readingLevel: 'early', chapters: [{ html: '<p>Once upon a time.</p>' }],
    });
  });

  it('refuses restricted, missing and unreadable stories', async () => {
    const { child } = await shelf();
    expect(await child.outcome('GET', '/api/stories/grown-up')).toEqual([403, 'age_gated']);
    expect(await child.outcome('PUT', '/api/stories/grown-up/bookmark', { chapterIndex: 0 })).toEqual([403, 'age_gated']);
    expect(await child.outcome('GET', '/api/stories/game')).toEqual([404, 'story_not_found']);
    expect(await child.outcome('GET', '/api/stories/broken')).toEqual([500, 'story_unreadable']);
  });

  it('keeps a bookmark per child, even after time is up', async () => {
    const { child, parent, ada, ben, signIn } = await shelf();
    const save = (body: object) => child.request('PUT', '/api/stories/rabbit/bookmark', body);
    const { bookmark } = (await save({ chapterIndex: 1, position: 0.5 })).json();
    expect(bookmark).toMatchObject({ chapterIndex: 1, position: 0.5 });
    expect((await child.get('/api/stories/rabbit')).json().bookmark).toEqual(bookmark);
    const other = await signIn(MAC.tablet, ben, '5678');
    expect((await other.get('/api/stories/rabbit')).json().bookmark).toBeNull();

    expect((await save({ chapterIndex: 2 })).statusCode).toBe(400);
    expect((await save({ chapterIndex: 0, position: 2 })).statusCode).toBe(400);

    await parent.post(`/api/admin/profiles/${ada}/pause`);
    expect(await child.outcome('GET', '/api/stories/rabbit')).toEqual([403, 'paused']);
    expect((await save({ chapterIndex: 0 })).statusCode).toBe(200);
  });
});

describe('sanitizeHtml', () => {
  const clean = (html: string) => sanitizeHtml(html, (src) => (src.startsWith('ok') ? `/x/${src}` : null));

  it.each([
    ['<p class="a" style="x">Hi <em>you</em></p>', '<p>Hi <em>you</em></p>'],
    ['<a href="javascript:alert(1)">link</a>', 'link'],
    ['<script>alert(1)</script>ok', 'ok'],
    ['<ScRiPt >alert(1)</sCrIpT >ok', 'ok'],
    ['<scr<!-- -->ipt>alert(1)</script>', ''],
    ['before<script>alert(1)', 'before'],
    ['<svg><g onload="x"><p>no</p></g></svg>yes', 'yes'],
    ['<svg onload="alert(1)"/>Hello', 'Hello'],
    ['<iframe src="https://evil.com">fallback</iframe>ok', 'ok'],
    ['<object data="https://evil.com/x.swf">fallback</object>ok', 'ok'],
    ['<embed src="https://evil.com/x.swf">ok', 'ok'],
    ['<noscript><img src="ok.png"></noscript>ok', 'ok'],
    ['<img src="ok.png" onerror="alert(1)">', '<img src="/x/ok.png" alt="">'],
    ['<img src="https://example.org/a.png">', ''],
    ['<img src="javascript:alert(1)">', ''],
    ['<img src="vbscript:msgbox(1)">', ''],
    ['<img src="data:text/html,<script>alert(1)</script>">', ''],
    ['<a href="https://example.org">out</a>', 'out'],
    ['<br></br>', '<br>'],
    ['<img src=ok"onerror=alert(1)>', '<img src="/x/ok&quot;onerror=alert(1)" alt="">'],
    ['<p title="<script>">x</p>', '<p>x</p>'],
    ['1 < 2 &amp; 3 & 4', '1 &lt; 2 &amp; 3 &amp; 4'],
    ['<!DOCTYPE html><html><head><title>T</title></head><body><p>x</p></body></html>', '<p>x</p>'],
    ['<!-- <p>hidden</p> -->shown', 'shown'],
    ['<p', '&lt;p'],
  ])('%s', (input, output) => {
    expect(clean(input)).toBe(output);
  });
});
