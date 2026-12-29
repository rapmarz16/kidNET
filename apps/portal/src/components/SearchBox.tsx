import { useEffect, useRef, useState } from 'react';
import { navigate, onNavigate, searchPath, useSearchQuery } from '../navigation.js';

const SETTLE_MS = 200;

/** Searches every wing. The address holds the words, so Back and reloading keep the results. */
export function SearchBox({ isSearchPage }: { isSearchPage: boolean }) {
  const query = useSearchQuery();
  // What is typed but not in the address yet. Browsers limit how often a page may change its address.
  const [draft, setDraft] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Leaving for another page drops unfinished typing, which must not pull the child back.
  useEffect(() => {
    const stop = onNavigate(() => {
      clearTimeout(timerRef.current);
      setDraft(null);
    });
    return () => {
      stop();
      clearTimeout(timerRef.current);
    };
  }, []);

  const value = draft ?? (isSearchPage ? query : '');
  const open = (text: string) => {
    clearTimeout(timerRef.current);
    if (isSearchPage || text.trim() !== '') navigate(searchPath(text), { replace: isSearchPage });
    setDraft(null);
  };

  return (
    <form
      className="topbar-search"
      role="search"
      aria-label="All of KidNet"
      onSubmit={(event) => {
        event.preventDefault();
        open(value);
      }}
    >
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <path d="M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        aria-label="Search everything"
        placeholder="Search"
        autoComplete="off"
        maxLength={120}
        value={value}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          clearTimeout(timerRef.current);
          if (isSearchPage || text.trim() !== '') timerRef.current = setTimeout(() => open(text), SETTLE_MS);
        }}
      />
    </form>
  );
}
