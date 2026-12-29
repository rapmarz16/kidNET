import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PLAY_SOURCES_LOCK, loadSources, planStaging, stageSource, type LockedSource } from '../src/index.js';
import { run } from '../src/run.js';
import { source, tempDir } from './helpers.js';

async function cli(cwd: string, ...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(args, { cwd, out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('commands', () => {
  it('scans, builds, verifies and extracts', async () => {
    const cwd = source();
    expect(await cli(cwd, 'scan', '.')).toEqual({ code: 0, out: '4 files, 0 errors, 0 warnings', err: '' });
    const out = tempDir();
    expect((await cli(cwd, 'build', '.', '--out', out)).code).toBe(0);
    expect((await cli(out, 'verify', 'tiny-pack-1.0.0.kidpack')).out).toContain('is intact (1 items)');
    expect((await cli(out, 'extract', 'tiny-pack-1.0.0.kidpack', '--out', 'packs')).code).toBe(0);
    expect(existsSync(join(out, 'packs/tiny-pack/manifest.json'))).toBe(true);
  });

  it('explains rejections and honours --allow-personal-nc', async () => {
    const cwd = source({ licenseSpdx: 'CC-BY-NC-SA-4.0' });
    const rejected = await cli(cwd, 'scan', '.');
    expect(rejected.code).toBe(1);
    expect(rejected.err).toContain('[license-not-allowed] manifest.json: tiny-game: CC-BY-NC-SA-4.0');
    expect((await cli(cwd, 'scan', '.', '--allow-personal-nc')).code).toBe(0);
  });

  it.each([[[]], [['dance']], [['scan']], [['extract', 'x']], [['scan', '.', '--what']], [['stage-learn', '--tier', 'x']]])(
    'answers %j with usage help',
    async (args) => {
      const result = await cli(tempDir(), ...args);
      expect(result.code).toBe(2);
      expect(result.err).toContain('Usage: pack-builder');
    },
  );
});

describe('sources.lock.json', () => {
  it('covers the Learn Wing, with a pin for everything that is downloaded', async () => {
    const sources = await loadSources();
    const types = new Set(sources.map((item) => item.type));
    for (const type of [
      'zim_archive', 'story_book', 'sugarizer_app', 'blockly_game', 'wasm_puzzle',
      'html5_app', 'jclic_activity', 'h5p_activity', 'game_html5',
    ]) {
      expect(types).toContain(type);
    }
    expect(new Set(sources.map((item) => item.storageTier))).toEqual(new Set(['starter', 'standard', 'full']));
  });

  it('keeps licenses that are not allowed out of the plan', async () => {
    const sources = await loadSources();
    const blocked = (steps: ReturnType<typeof planStaging>) =>
      steps.filter((step) => step.blocked).map((step) => step.source.slug);
    expect(blocked(planStaging(sources, { tier: 'starter' }))).toEqual([]);
    expect(blocked(planStaging(sources, { tier: 'full' }))).toEqual(['khan-academy-en']);
    expect(blocked(planStaging(sources, { tier: 'full', allowPersonalNc: true }))).toEqual([]);
  });

  it('stages one edition of a superseded source', async () => {
    const sources = await loadSources();
    const wikipedias = (tier: 'starter' | 'standard') =>
      planStaging(sources, { tier }).map((step) => step.source.slug).filter((slug) => slug.startsWith('wikipedia'));
    expect(wikipedias('starter')).toEqual(['wikipedia-simple-nopic']);
    expect(wikipedias('standard')).toEqual(['wikipedia-simple-maxi']);
  });

  it('prints the plan under --dry-run without writing anything', async () => {
    const cwd = tempDir();
    const { code, out } = await cli(cwd, 'stage-learn', '--dry-run');
    expect(code).toBe(0);
    expect(out).toContain('WOULD FETCH vikidia-en');
    expect(out).toContain('WOULD FETCH jclic-player');
    expect(out).toContain('WOULD FETCH sugarizer');
    expect(out).not.toContain('BLOCKED');
    expect(out).toContain('Nothing was downloaded.');
    expect(readdirSync(cwd)).toEqual([]);
  });

  it('validates play-sources.lock.json and prints stage-play --dry-run cleanly', async () => {
    const sources = await loadSources(PLAY_SOURCES_LOCK);
    const slugs = new Set(sources.map((item) => item.slug));
    for (const slug of [
      'sandspiel', 'chrome-music-lab', 'shapez-factory', 'volt-4wd', 'modern-tetris',
      'klondike-solitaire', 'tic80-grow-quickly', 'wasm4-snake', 'js13k-stolen-sword',
    ]) {
      expect(slugs).toContain(slug);
    }
    expect(planStaging(sources, { tier: 'full' }).filter((step) => step.blocked)).toEqual([]);

    const cwd = tempDir();
    const { code, out } = await cli(cwd, 'stage-play', '--dry-run');
    expect(code).toBe(0);
    expect(out).toContain('WOULD FETCH sandspiel');
    expect(out).toContain('WOULD FETCH chrome-music-lab');
    expect(out).toContain('WOULD FETCH tic80-grow-quickly');
    expect(out).toContain('WOULD FETCH wasm4-snake');
    expect(out).not.toContain('BLOCKED');
    expect(out).toContain('Nothing was downloaded.');
    expect(readdirSync(cwd)).toEqual([]);
  });
});

describe('fetching a git source', () => {
  it('checks out exactly the pinned commit, without its history', async () => {
    const repo = tempDir();
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', ...args], { cwd: repo, encoding: 'utf8' });
    git('init', '--quiet');
    writeFileSync(join(repo, 'index.html'), 'pinned');
    git('add', '.');
    git('commit', '--quiet', '-m', 'one');
    const commit = git('rev-parse', 'HEAD').trim();
    writeFileSync(join(repo, 'index.html'), 'newer');
    git('commit', '--quiet', '-am', 'two');

    // A local repository stands in for the https address that the lock file requires.
    const pinned = { slug: 'tiny', delivery: { kind: 'git', url: pathToFileURL(repo).href, commit } } as LockedSource;
    const dir = await stageSource(pinned, tempDir());
    expect(readFileSync(join(dir!, 'index.html'), 'utf8')).toBe('pinned');
    expect(readdirSync(dir!)).toEqual(['index.html']);
  });
});

describe('fetching a ZIM', () => {
  const body = 'zim bytes';
  const zim = (sha256: string) =>
    ({
      slug: 'tiny',
      delivery: { kind: 'zim', url: 'https://example.org/tiny_2026-01.zim', sha256, sizeBytes: 9 },
    }) as LockedSource;
  const fetcher = async () => new Response(body);

  it('keeps a file only when it matches its pin', async () => {
    const out = tempDir();
    const good = zim(createHash('sha256').update(body).digest('hex'));
    const file = await stageSource(good, out, fetcher);
    expect(readFileSync(file!, 'utf8')).toBe(body);
    // Already there, so nothing is fetched again.
    expect(await stageSource(good, out, () => Promise.reject(new Error('fetched twice')))).toBe(file);

    const other = tempDir();
    await expect(stageSource(zim('0'.repeat(64)), other, fetcher)).rejects.toThrow('pinned SHA-256');
    expect(readdirSync(join(other, 'zims'))).toEqual([]);
  });
});
