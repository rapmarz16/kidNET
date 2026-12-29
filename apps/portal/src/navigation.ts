import { useSyncExternalStore, type MouseEvent } from 'react';
import { WINGS, type Wing } from '@kidnet/shared';
import { PARENT_TABS, type ParentTab } from './lib/parent-tabs.js';

const CHANGE_EVENT = 'kidnet:navigate';

const STORY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type Route =
  | { page: 'welcome' | 'setup' | 'home' | 'search' | 'credits' }
  | { page: 'wing'; wing: Wing }
  | { page: 'story'; slug: string }
  | { page: 'parent'; tab: ParentTab }
  | { page: 'not-found' };

export function parseRoute(pathname: string): Route {
  const [first, second, ...rest] = pathname.split('/').filter(Boolean);
  if (first === undefined) return { page: 'home' };
  if (rest.length > 0) return { page: 'not-found' };
  if (first === 'wing') {
    const wing = WINGS.find((name) => name === second);
    return wing ? { page: 'wing', wing } : { page: 'not-found' };
  }
  if (first === 'story' && second !== undefined) {
    try {
      const slug = decodeURIComponent(second);
      return STORY_SLUG_PATTERN.test(slug) ? { page: 'story', slug } : { page: 'not-found' };
    } catch {
      return { page: 'not-found' };
    }
  }
  if (first === 'parent') {
    const tab = second === undefined ? 'board' : PARENT_TABS.find(({ id }) => id === second)?.id;
    return tab ? { page: 'parent', tab } : { page: 'not-found' };
  }
  if (second === undefined && (first === 'welcome' || first === 'setup' || first === 'search' || first === 'credits')) {
    return { page: first };
  }
  return { page: 'not-found' };
}

/** Calls back after every page change. Returns a function that stops it. */
export function onNavigate(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function usePathname(): string {
  return useSyncExternalStore(onNavigate, () => window.location.pathname);
}

export const searchPath = (query: string): string =>
  query === '' ? '/search' : `/search?q=${encodeURIComponent(query)}`;

/** The words in a search page's address. */
export function useSearchQuery(): string {
  const search = useSyncExternalStore(onNavigate, () => window.location.search);
  return new URLSearchParams(search).get('q') ?? '';
}

export function navigate(path: string, { replace = false } = {}): void {
  if (path === window.location.pathname + window.location.search) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', path);
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Props for an `<a>` that changes page without a reload, but still opens in a new tab if asked. */
export function linkTo(path: string) {
  return {
    href: path,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(path);
    },
  };
}
