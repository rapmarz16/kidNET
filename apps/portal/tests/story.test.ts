import { describe, expect, it } from 'vitest';
import {
  clampChapterIndex,
  clampPosition,
  hasBookmarkChanged,
  readStoryFontSize,
  saveStoryFontSize,
  scrollProgress,
} from '../src/lib/story.js';

describe('Story Reader helpers', () => {
  it('clamps chapter indexes safely', () => {
    expect(clampChapterIndex(undefined, 3)).toBe(0);
    expect(clampChapterIndex(null, 3)).toBe(0);
    expect(clampChapterIndex(-2, 3)).toBe(0);
    expect(clampChapterIndex(1.9, 3)).toBe(1);
    expect(clampChapterIndex(9, 3)).toBe(2);
    expect(clampChapterIndex(Number.NaN, 3)).toBe(0);
    expect(clampChapterIndex(2, 0)).toBe(0);
  });

  it('clamps positions and computes scroll progress', () => {
    expect(clampPosition(-0.5)).toBe(0);
    expect(clampPosition(1.5)).toBe(1);
    expect(clampPosition(Number.NaN)).toBe(0);
    expect(clampPosition(0.123456)).toBe(0.123);
    expect(scrollProgress(0, 800, 800)).toBe(0);
    expect(scrollProgress(250, 1200, 700)).toBe(0.5);
    expect(scrollProgress(600, 1200, 700)).toBe(1);
  });

  it('detects meaningful bookmark changes', () => {
    expect(hasBookmarkChanged(null, { chapterIndex: 0, position: 0 })).toBe(true);
    expect(hasBookmarkChanged({ chapterIndex: 0, position: 0.2 }, { chapterIndex: 0, position: 0.21 })).toBe(
      false,
    );
    expect(hasBookmarkChanged({ chapterIndex: 0, position: 0.2 }, { chapterIndex: 0, position: 0.25 })).toBe(
      true,
    );
    expect(hasBookmarkChanged({ chapterIndex: 0, position: 0.2 }, { chapterIndex: 1, position: 0.2 })).toBe(
      true,
    );
  });

  it('reads and saves font size preferences with graceful fallbacks', () => {
    const map = new Map<string, string>();
    const store = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    };
    expect(readStoryFontSize(store)).toBe('medium');
    saveStoryFontSize(store, 'large');
    expect(readStoryFontSize(store)).toBe('large');
    map.set('kidnet:story-font-size', 'huge');
    expect(readStoryFontSize(store)).toBe('medium');

    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readStoryFontSize(broken)).toBe('medium');
    expect(() => saveStoryFontSize(broken, 'small')).not.toThrow();
  });
});
