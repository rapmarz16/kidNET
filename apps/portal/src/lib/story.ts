export const STORY_FONT_SIZES = ['small', 'medium', 'large'] as const;
export type StoryFontSize = (typeof STORY_FONT_SIZES)[number];

export const STORY_FONT_LABELS: Record<StoryFontSize, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
};

const FONT_SIZE_KEY = 'kidnet:story-font-size';

type TextStore = Pick<Storage, 'getItem' | 'setItem'>;

export function readStoryFontSize(store: Pick<TextStore, 'getItem'>): StoryFontSize {
  try {
    const stored = store.getItem(FONT_SIZE_KEY);
    return STORY_FONT_SIZES.find((size) => size === stored) ?? 'medium';
  } catch {
    return 'medium';
  }
}

export function saveStoryFontSize(store: Pick<TextStore, 'setItem'>, size: StoryFontSize): void {
  try {
    store.setItem(FONT_SIZE_KEY, size);
  } catch {
    // Storage may be full or blocked; font size is only a comfort preference.
  }
}

export function clampChapterIndex(index: number | null | undefined, chapterCount: number): number {
  if (chapterCount <= 0 || typeof index !== 'number' || !Number.isFinite(index)) return 0;
  return Math.min(chapterCount - 1, Math.max(0, Math.trunc(index)));
}

export function clampPosition(position: number): number {
  if (!Number.isFinite(position)) return 0;
  return Math.round(Math.min(1, Math.max(0, position)) * 1000) / 1000;
}

export function scrollProgress(scrollTop: number, scrollHeight: number, clientHeight: number): number {
  const scrollable = scrollHeight - clientHeight;
  if (scrollable <= 0) return 0;
  return clampPosition(scrollTop / scrollable);
}

export interface BookmarkPlace {
  chapterIndex: number;
  position: number;
}

/** Avoids redundant writes when neither chapter nor scroll position changed meaningfully. */
export function hasBookmarkChanged(previous: BookmarkPlace | null, next: BookmarkPlace): boolean {
  if (previous === null) return true;
  if (previous.chapterIndex !== next.chapterIndex) return true;
  return Math.abs(previous.position - next.position) >= 0.02;
}
