import type { Wing } from '@kidnet/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Choice, ErrorText, Field } from '../components/ui.js';
import { useLoadable, type LiveSession } from '../hooks.js';
import {
  STORY_FONT_LABELS,
  STORY_FONT_SIZES,
  clampChapterIndex,
  clampPosition,
  hasBookmarkChanged,
  readStoryFontSize,
  saveStoryFontSize,
  scrollProgress,
  type BookmarkPlace,
  type StoryFontSize,
} from '../lib/story.js';
import { WING_COPY } from '../lib/wings.js';
import { linkTo } from '../navigation.js';

const SCROLL_SAVE_MS = 1200;

interface StoryReaderProps {
  slug: string;
  session: LiveSession;
  /** Lets the host page track the story's wing and item in live session heartbeats. */
  onLoaded: (info: { slug: string; wing: Wing; itemId: string }) => void;
}

function readScrollPosition(): number {
  return scrollProgress(window.scrollY, document.documentElement.scrollHeight, window.innerHeight);
}

export function StoryReader({ slug, session, onLoaded }: StoryReaderProps) {
  const load = useCallback((signal?: AbortSignal) => api.story(slug, signal), [slug]);
  const { data: story, error } = useLoadable(load);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [fontSize, setFontSize] = useState<StoryFontSize>(() => readStoryFontSize(window.localStorage));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const loadedRef = useRef<{ slug: string; chapterCount: number } | null>(null);
  const initializedSlugRef = useRef<string | null>(null);
  const chapterRef = useRef(0);
  const lastSavedRef = useRef<BookmarkPlace | null>(null);
  const { reportLaunch } = session;

  const persistPlace = useCallback(
    (place: BookmarkPlace, options: { keepalive?: boolean; force?: boolean } = {}) => {
      const loaded = loadedRef.current;
      if (!loaded || loaded.slug !== slug || place.chapterIndex >= loaded.chapterCount) return;
      const normalized: BookmarkPlace = {
        chapterIndex: clampChapterIndex(place.chapterIndex, loaded.chapterCount),
        position: clampPosition(place.position),
      };
      if (!options.force && !hasBookmarkChanged(lastSavedRef.current, normalized)) return;
      const previous = lastSavedRef.current;
      lastSavedRef.current = normalized;
      void api.saveStoryBookmark(slug, normalized, { keepalive: options.keepalive }).then(
        () => {
          if (mountedRef.current) setSavedNotice('Place saved');
        },
        () => {
          if (lastSavedRef.current === normalized) lastSavedRef.current = previous;
        },
      );
    },
    [slug],
  );

  // Restore bookmark and report active wing/item once the story loads.
  useEffect(() => {
    if (!story || story.slug !== slug || initializedSlugRef.current === story.slug) return;
    initializedSlugRef.current = story.slug;
    loadedRef.current = { slug: story.slug, chapterCount: story.chapters.length };

    const startChapter = clampChapterIndex(story.bookmark?.chapterIndex, story.chapters.length);
    const startPosition = clampPosition(story.bookmark?.position ?? 0);
    chapterRef.current = startChapter;
    setChapterIndex(startChapter);
    lastSavedRef.current = story.bookmark
      ? { chapterIndex: startChapter, position: startPosition }
      : { chapterIndex: 0, position: 0 };
    onLoaded({ slug: story.slug, wing: story.wing, itemId: story.id });
    reportLaunch(story.wing, story.id);

    if (startPosition > 0) {
      const frame = requestAnimationFrame(() => {
        const scrollable = document.documentElement.scrollHeight - window.innerHeight;
        if (scrollable > 0) window.scrollTo(0, Math.round(scrollable * startPosition));
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [story, slug, onLoaded, reportLaunch]);

  // Save bookmark when scroll settles.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        persistPlace({ chapterIndex: chapterRef.current, position: readScrollPosition() });
      }, SCROLL_SAVE_MS);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [persistPlace]);

  // Save bookmark immediately on wind-down save grace (2m grace or new saveGrace callback).
  const inGrace = session.windDown === 'grace_2m';
  const prevGraceCountRef = useRef(session.saveGraceCount);
  useEffect(() => {
    const newGraceTrigger = session.saveGraceCount > prevGraceCountRef.current;
    prevGraceCountRef.current = session.saveGraceCount;
    if (!inGrace && !newGraceTrigger) return;
    persistPlace({ chapterIndex: chapterRef.current, position: readScrollPosition() }, { force: true });
  }, [inGrace, session.saveGraceCount, persistPlace]);

  // Best-effort bookmark save on pagehide, tab switch, and unmount (including sleep/pause transitions).
  useEffect(() => {
    mountedRef.current = true;
    const saveNow = () => {
      persistPlace(
        { chapterIndex: chapterRef.current, position: readScrollPosition() },
        { keepalive: true },
      );
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveNow();
    };
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pagehide', saveNow);
      document.removeEventListener('visibilitychange', onVisibility);
      saveNow();
    };
  }, [persistPlace]);

  const changeFontSize = (next: StoryFontSize) => {
    setFontSize(next);
    saveStoryFontSize(window.localStorage, next);
  };

  if (error) {
    return (
      <main className="page story-page">
        <section className="panel notice">
          <h1>Could not open story</h1>
          <ErrorText>{error}</ErrorText>
          <div className="row">
            <a className="button primary" {...linkTo('/wing/learn')}>
              Back to Learn
            </a>
            <a className="button" {...linkTo('/')}>
              Back to Home
            </a>
          </div>
        </section>
      </main>
    );
  }

  if (!story) {
    return (
      <main className="page story-page">
        <section className="panel notice" role="status">
          <h1>Opening story…</h1>
        </section>
      </main>
    );
  }

  const chapterCount = story.chapters.length;
  const activeIndex = clampChapterIndex(chapterIndex, chapterCount);
  const chapter = story.chapters[activeIndex]!;
  const hasPrevious = activeIndex > 0;
  const hasNext = activeIndex < chapterCount - 1;

  const goToChapter = (nextIndex: number) => {
    const clamped = clampChapterIndex(nextIndex, chapterCount);
    chapterRef.current = clamped;
    setChapterIndex(clamped);
    setSavedNotice(null);
    window.scrollTo(0, 0);
    persistPlace({ chapterIndex: clamped, position: 0 }, { force: true });
  };

  return (
    <main className="page story-page">
      <div className="story-toolbar">
        <a className="button" {...linkTo(`/wing/${story.wing}`)}>
          Back to {WING_COPY[story.wing].title}
        </a>
        <Choice
          label="Text size"
          value={fontSize}
          options={STORY_FONT_SIZES.map((size) => ({ value: size, label: STORY_FONT_LABELS[size] }))}
          onChange={changeFontSize}
        />
      </div>

      <article className={`panel story-reader story-size-${fontSize}`}>
        <header className="story-header">
          <div className="story-meta">
            <span className="story-badge">{story.readingLevel}</span>
            {chapterCount > 1 && (
              <span className="hint">
                Chapter {activeIndex + 1} of {chapterCount}
              </span>
            )}
            {savedNotice && (
              <span className="hint" role="status">
                {savedNotice}
              </span>
            )}
          </div>
          <h1>{story.title}</h1>
          {story.author && <p className="lead">by {story.author}</p>}
        </header>

        {chapterCount > 1 && (
          <nav className="story-nav" aria-label="Chapters">
            <Field label="Chapter">
              <select
                aria-label="Chapter"
                value={String(activeIndex)}
                onChange={(event) => goToChapter(Number(event.target.value))}
              >
                {story.chapters.map((entry) => (
                  <option key={entry.index} value={String(entry.index)}>
                    {entry.index + 1}. {entry.title}
                  </option>
                ))}
              </select>
            </Field>
          </nav>
        )}

        {chapterCount > 1 && <h2 className="story-chapter-title">{chapter.title}</h2>}
        {/* HTML is sanitized server-side in apps/server/src/content/stories.ts (tags-only allowlist, no attributes except safe local img src/alt). */}
        <div className="story-content" dangerouslySetInnerHTML={{ __html: chapter.html }} />

        {chapterCount > 1 && (
          <nav className="story-pager" aria-label="Chapter navigation">
            <button
              type="button"
              disabled={!hasPrevious}
              onClick={() => goToChapter(activeIndex - 1)}
            >
              Previous chapter
            </button>
            <button
              type="button"
              className="primary"
              disabled={!hasNext}
              onClick={() => goToChapter(activeIndex + 1)}
            >
              Next chapter
            </button>
          </nav>
        )}
      </article>
    </main>
  );
}
