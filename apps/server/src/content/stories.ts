import { readFile } from 'node:fs/promises';
import { extname, posix } from 'node:path';
import { AGE_TIER_INFO, isSafeRelativePath } from '@kidnet/shared';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { decodeEntities, escapeHtml, tagsOf } from '../html.js';
import { resolvePackFile } from '../proxy/pack-files.js';
import type { ContentItem } from './store.js';

const MAX_STORY_BYTES = 8 * 1024 * 1024;

const chapterSchema = z
  .object({ title: z.string().trim().min(1).optional(), html: z.string().optional(), text: z.string().optional() })
  .refine((chapter) => (chapter.html === undefined) !== (chapter.text === undefined), 'needs either html or text');

/** The file a `story_book` item's `entryPath` names. Plain `.html` and `.txt` files work too. */
const storyFileSchema = z.object({
  title: z.string().trim().min(1).optional(),
  author: z.string().trim().min(1).optional(),
  readingLevel: z.string().trim().min(1).optional(),
  chapters: z.array(chapterSchema).min(1),
});

export interface StoryChapter {
  index: number;
  title: string;
  /** Sanitized, so it is safe to insert into the page. */
  html: string;
}

export interface Bookmark {
  chapterIndex: number;
  /** How far through the chapter, from 0 to 1. */
  position: number;
  updatedAt: string;
}

export interface Story {
  id: string;
  slug: string;
  title: string;
  author: string | null;
  summary: string | null;
  readingLevel: string;
  chapters: StoryChapter[];
  bookmark: Bookmark | null;
}

export const bookmarkSchema = z.object({
  chapterIndex: z.int().nonnegative(),
  position: z.number().min(0).max(1).default(0),
});

// --- Reading -----------------------------------------------------------------------

export async function readStory(item: ContentItem, packsDir: string): Promise<Omit<Story, 'bookmark'>> {
  if (!item.entryPath) throw unreadable(item);
  const file = await resolvePackFile(packsDir, item.packSlug, item.entryPath);
  if (file.size > MAX_STORY_BYTES) throw unreadable(item);
  const text = await readFile(file.absolute, 'utf8');
  const story = parseStory(item, text);
  const folder = posix.dirname(item.entryPath);
  return {
    id: item.id,
    slug: item.slug,
    title: story.title ?? item.title,
    author: story.author ?? null,
    summary: item.summary,
    readingLevel: story.readingLevel ?? levelFromTags(item),
    chapters: story.chapters.map((chapter, index) => ({
      index,
      title: chapter.title ?? `Chapter ${index + 1}`,
      html:
        chapter.html === undefined
          ? paragraphs(chapter.text!)
          : sanitizeHtml(chapter.html, (src) => imageUrl(item.slug, folder, src)),
    })),
  };
}

function parseStory(item: ContentItem, text: string): z.infer<typeof storyFileSchema> {
  switch (extname(item.entryPath!).toLowerCase()) {
    case '.json': {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw unreadable(item);
      }
      const parsed = storyFileSchema.safeParse(json);
      if (!parsed.success) throw unreadable(item);
      return parsed.data;
    }
    case '.html':
    case '.htm':
    case '.xhtml':
      return { chapters: [{ title: item.title, html: text }] };
    case '.txt':
      return { chapters: [{ title: item.title, text }] };
    default:
      throw unreadable(item);
  }
}

const unreadable = (item: ContentItem) =>
  new ApiError(500, 'story_unreadable', `The story "${item.slug}" could not be read`);

/** A `reading-level-...` tag if the pack has one, or else the youngest age group it is meant for. */
function levelFromTags({ tags, ageTiers }: ContentItem): string {
  const prefix = 'reading-level-';
  const tag = tags.find((name) => name.startsWith(prefix));
  if (tag) return tag.slice(prefix.length);
  return `Ages ${AGE_TIER_INFO[ageTiers.reduce((a, b) => (a < b ? a : b))].range}`;
}

function paragraphs(text: string): string {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) => `<p>${escapeHtml(part)}</p>`)
    .join('\n');
}

/** Pictures inside the same pack, through the gated route. */
function imageUrl(slug: string, folder: string, src: string): string | null {
  const path = posix.normalize(posix.join(folder, src));
  if (!isSafeRelativePath(src.replace(/^(?:\.\.?\/)+/, '')) || !isSafeRelativePath(path)) return null;
  return `/apps/${slug}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

// --- Sanitizing --------------------------------------------------------------------

const ALLOWED_TAGS = new Set(
  ('p br hr h1 h2 h3 h4 h5 h6 em strong i b u s small sub sup blockquote q cite pre code ' +
    'ul ol li dl dt dd figure figcaption div span table thead tbody tr th td').split(' '),
);
const VOID_TAGS = new Set(['br', 'hr']);
const FOREIGN_SELF_CLOSING = new Set(['svg', 'math']);
const DROPPED_WITH_CONTENT = new Set(
  ('script style textarea title xmp iframe noembed noframes noscript head object applet template svg math select').split(' '),
);

/**
 * Keeps plain formatting and local pictures. The output is written from scratch, with no attribute
 * copied from the input, so nothing in a story can run code or load another site.
 */
export function sanitizeHtml(input: string, mapImage: (src: string) => string | null): string {
  const html = input.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  // Only character references survive unescaped, and those can never form a tag.
  const text = (from: number, to: number) =>
    html
      .slice(from, to)
      .replace(/<[!?][^>]*>?/g, '')
      .replace(/&(?!(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,30});)/gi, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  let out = '';
  let position = 0;
  let dropping: { name: string; depth: number } | null = null;
  for (const tag of tagsOf(html)) {
    if (dropping) {
      if (tag.name === dropping.name) {
        if (!tag.isClosing && FOREIGN_SELF_CLOSING.has(tag.name) && tag.selfClosing) {
          position = tag.end;
          continue;
        }
        dropping.depth += tag.isClosing ? -1 : 1;
      }
      if (dropping.depth === 0) dropping = null;
      position = tag.end;
      continue;
    }
    out += text(position, tag.start);
    position = tag.end;
    if (DROPPED_WITH_CONTENT.has(tag.name)) {
      if (!tag.isClosing && !(FOREIGN_SELF_CLOSING.has(tag.name) && tag.selfClosing)) {
        dropping = { name: tag.name, depth: 1 };
      }
    } else if (tag.name === 'img' && !tag.isClosing) {
      const value = (name: string) =>
        decodeEntities(tag.attributes.find((attribute) => attribute.name === name)?.value ?? '');
      const src = mapImage(value('src').trim());
      if (src) out += `<img src="${escapeHtml(src)}" alt="${escapeHtml(value('alt'))}">`;
    } else if (ALLOWED_TAGS.has(tag.name)) {
      if (tag.isClosing && VOID_TAGS.has(tag.name)) continue;
      out += tag.isClosing ? `</${tag.name}>` : `<${tag.name}>`;
    }
  }
  return (dropping ? out : out + text(position, html.length)).trim();
}
