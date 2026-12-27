import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const THUMB_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">' +
  '<rect width="120" height="80" rx="12" fill="#cfe1f5"/>' +
  '<circle cx="60" cy="40" r="22" fill="#17568f"/>' +
  '</svg>';

const STORY_THUMB_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">' +
  '<rect width="120" height="80" rx="12" fill="#fbdcc4"/>' +
  '<circle cx="60" cy="40" r="20" fill="#b8430a"/>' +
  '</svg>';

/**
 * Writes a real schema-valid fixture pack into `packsDir/fixture-starter`:
 * 1. Kid-accessible HTML5 app with a real pack-relative SVG thumbnail
 * 2. Two-chapter `story_book` JSON with author and reading level
 * 3. Age-restricted Tier-3 item that Tier-1 children must not see by default
 */
export async function writeFixturePack(packsDir) {
  const dir = join(packsDir, 'fixture-starter');
  const manifest = {
    schemaVersion: 1,
    pack: {
      slug: 'fixture-starter',
      title: 'Fixture Starter Pack',
      version: '1.0.0',
      license: 'MIT and CC-BY-4.0',
      attribution: 'KidNet Fixture Contributors',
    },
    items: [
      {
        slug: 'star-counter',
        title: 'Star Counter',
        summary: 'Count glowing stars in the night sky.',
        wing: 'learn',
        type: 'html5_app',
        genre: 'math',
        executionModel: 'client_static',
        inputModes: ['touch', 'mouse'],
        minAge: 4,
        maxAge: 18,
        ageTiers: [1, 2, 3, 4],
        accessLevelDefault: 'guided',
        tags: ['counting', 'stars'],
        entryPath: 'star-counter/index.html',
        thumbnail: 'star-counter/thumb.svg',
        offlineVerified: true,
        licenseSpdx: 'MIT',
        license: 'MIT License',
        attribution: 'Star Counter Authors',
      },
      {
        slug: 'moon-fox',
        title: 'The Moon Fox',
        summary: 'A gentle bedtime tale in two short chapters.',
        wing: 'learn',
        type: 'story_book',
        genre: 'literacy',
        executionModel: 'client_static',
        inputModes: ['touch', 'mouse', 'keyboard'],
        minAge: 4,
        maxAge: 18,
        ageTiers: [1, 2, 3, 4],
        accessLevelDefault: 'guided',
        tags: ['bedtime', 'fox'],
        entryPath: 'stories/moon-fox.json',
        thumbnail: 'stories/moon-fox.svg',
        offlineVerified: true,
        licenseSpdx: 'CC-BY-4.0',
        license: 'Creative Commons Attribution 4.0',
        attribution: 'Nora Reed',
      },
      {
        slug: 'orbit-lab',
        title: 'Orbit Lab',
        summary: 'Planetary gravity experiments for older explorers.',
        wing: 'learn',
        type: 'html5_app',
        genre: 'science',
        executionModel: 'client_static',
        inputModes: ['touch', 'mouse'],
        minAge: 10,
        maxAge: 18,
        ageTiers: [3, 4],
        accessLevelDefault: 'standard',
        tags: ['physics', 'space'],
        entryPath: 'orbit-lab/index.html',
        offlineVerified: true,
        licenseSpdx: 'MIT',
        license: 'MIT License',
        attribution: 'Orbit Lab Authors',
      },
    ],
  };

  const files = {
    'manifest.json': JSON.stringify(manifest, null, 2),
    'star-counter/index.html': '<!doctype html><html><body><h1>Star Counter</h1></body></html>',
    'star-counter/thumb.svg': THUMB_SVG,
    'stories/moon-fox.svg': STORY_THUMB_SVG,
    'stories/moon-fox.json': JSON.stringify(
      {
        title: 'The Moon Fox',
        author: 'Nora Reed',
        readingLevel: 'Early Reader',
        chapters: [
          {
            title: 'The Paper Lantern',
            html: '<p>Once upon a quiet evening, a little fox carried a glowing lantern down the mossy path.</p>',
          },
          {
            title: 'The Silver Hill',
            html: '<p>At the top of the silver hill, every owl and cricket sang goodnight beneath the moon.</p>',
          },
        ],
      },
      null,
      2,
    ),
    'orbit-lab/index.html': '<!doctype html><html><body><h1>Orbit Lab</h1></body></html>',
  };

  for (const [relativePath, content] of Object.entries(files)) {
    const target = join(dir, relativePath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
  }
  return dir;
}
