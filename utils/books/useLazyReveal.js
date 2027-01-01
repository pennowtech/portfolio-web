import { useEffect, useRef, useState } from 'react';

const DEFAULT_PAGE_SIZE = 60;

/**
 * Reveals `total` items a page at a time instead of rendering them all at
 * once -- the library can grow to thousands of books, and mounting that
 * many cards/rows up front is what made shelf/grid/table slow to scroll.
 *
 * `resetKey` should change whenever the underlying list changes in a way
 * that should start the reveal over from the top (a new search/filter/sort,
 * or switching shelves) -- pass the filter/sort values that define the
 * list, not the list itself (a new array each render would reset constantly).
 */
export function useLazyReveal(total, resetKey, { pageSize = DEFAULT_PAGE_SIZE } = {}) {
  const [count, setCount] = useState(pageSize);
  useEffect(() => {
    setCount(pageSize);
  }, [resetKey, pageSize]);

  const sentinelRef = useRef(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setCount((c) => Math.min(total, c + pageSize));
      },
      { rootMargin: '600px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [pageSize, total, count]);

  const revealed = Math.min(count, total);
  return { revealed, hasMore: revealed < total, sentinelRef, showMore: () => setCount((c) => c + pageSize) };
}
