import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { BOOK_SHELVES } from '@utils/books/bookService';
import { fetchCollections } from '@utils/books/collectionsApi';
import { BOOK_DRAG_MIME, MOVE_BOOK_EVENT } from '@utils/books/moveCollection';
import {
  FiBookOpen,
  FiBookmark,
  FiCode,
  FiCpu,
  FiCheckCircle,
  FiPlus,
  FiEdit3,
  FiLayers,
  FiList,
  FiZap,
  FiTrendingUp,
  FiFolder,
  FiChevronRight
} from 'react-icons/fi';

// Shelf count badge: only rendered when the page passed real counts (never a hardcoded number).
const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '';

const ShelfCount = ({ value, className = '' }) =>
  Number.isFinite(value) ? (
    <span
      className={`rounded-full bg-[#dfd7c8]/60 px-1.5 py-0.5 text-[11px] leading-4 font-mono tabular-nums dark:bg-[#2f302b] ${className}`}
    >
      {value}
    </span>
  ) : null;

const SYNC_LABELS = {
  ok: { text: 'Supabase connected', dot: 'bg-emerald-500 dark:bg-emerald-400' },
  loading: { text: 'Connecting…', dot: 'bg-stone-400' },
  warning: { text: 'Last action failed', dot: 'bg-amber-500' },
  error: { text: 'Supabase unreachable', dot: 'bg-rose-600 dark:bg-rose-400' }
};

export const AdminContextSidebar = ({ expanded, onOpenQuickAdd, shelfCounts = null, syncState = null }) => {
  const router = useRouter();
  const currentPath = router.pathname;

  // Determine active domain
  const isBooks = currentPath.startsWith('/admin/books');
  const isArticles = currentPath.startsWith('/admin/articles');
  const isIssues = currentPath.startsWith('/admin/issues');
  const isOverview = currentPath === '/admin';

  // Real, user-editable collections (fetchCollections) replace the fixed 4 once they load.
  const [collections, setCollections] = useState(BOOK_SHELVES.filter((s) => s.id !== 'all'));
  const [dropTargetShelf, setDropTargetShelf] = useState(null);
  useEffect(() => {
    const onHover = (event) => {
      setDropTargetShelf(event.detail?.shelfId || null);
    };
    window.addEventListener('sb:book-drag-hover', onHover);
    return () => window.removeEventListener('sb:book-drag-hover', onHover);
  }, []);
  useEffect(() => {
    if (!isBooks && !isOverview) return;
    let cancelled = false;
    const loadCollections = () => {
      fetchCollections()
        .then((list) => !cancelled && setCollections(list))
        .catch(() => {});
    };
    loadCollections();
    window.addEventListener('sb:collections-changed', loadCollections);
    return () => {
      cancelled = true;
      window.removeEventListener('sb:collections-changed', loadCollections);
    };
  }, [isBooks, isOverview]);

  if (!expanded) return null;

  const isAllBooksActive =
    currentPath === '/admin/books' &&
    (!router.query.shelf || router.query.shelf === 'all') &&
    router.query.status !== 'wishlist';

  return (
    <aside
      aria-label='Contextual Sub-Navigation'
      className='relative z-20 flex h-full w-[230px] shrink-0 flex-col border-r border-[#dfd7c8] bg-[#f7f1e3] text-[#302821] select-none dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6]'
    >
      {/* Dynamic Header Badge for Current Domain */}
      <div className='flex h-13 items-center justify-between border-b border-[#dfd7c8] px-3.5 dark:border-[#463f37]'>
        <div className='flex items-center gap-2 min-w-0'>
          {isBooks && <FiBookOpen className='size-4 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}
          {isArticles && <FiEdit3 className='size-4 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}
          {isIssues && <FiLayers className='size-4 shrink-0 text-[#8d422b] dark:text-[#f2b799]' aria-hidden='true' />}
          {isOverview && <FiZap className='size-4 shrink-0 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />}

          <span className='truncate text-xs font-bold uppercase tracking-wider text-[#302821] dark:text-[#faf3e6]'>
            {isBooks ? 'Library & Books' : isArticles ? 'Articles Studio' : isIssues ? 'Issueboard' : 'Command Hub'}
          </span>
        </div>

        {/* Quick Add Icon Button */}
        <button
          type='button'
          aria-label={
            isBooks ? 'Quick add book' : isArticles ? 'Quick add article' : isIssues ? 'Quick add issue' : 'Quick add'
          }
          onClick={() => onOpenQuickAdd?.(isBooks ? 'book' : isArticles ? 'article' : isIssues ? 'issue' : null)}
          className='flex size-7 items-center justify-center rounded-md border border-[#dfd7c8] bg-[#fcf8ef] text-[#635648] transition hover:border-[#145b43] hover:text-[#145b43] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa] dark:hover:border-[#88dbb6] dark:hover:text-[#88dbb6]'
          title='Quick Add'
        >
          <FiPlus className='size-3.5' aria-hidden='true' />
        </button>
      </div>

      {/* Sub-tree Menu Navigation */}
      <div className='flex-1 overflow-y-auto px-2 py-3 space-y-4'>
        {/* BOOKS DOMAIN TREE */}
        {(isBooks || isOverview) && (
          <div className='space-y-1'>
            <div className='px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
              Reading Shelves
            </div>
            <Link
              href='/admin/books?shelf=all'
              aria-current={isAllBooksActive ? 'page' : undefined}
              className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] ${
                isAllBooksActive
                  ? 'bg-[#145b43]/12 font-semibold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                  : 'text-[#302821] hover:bg-[#dfd7c8]/50 dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
              }`}
            >
              <div className='flex items-center gap-2'>
                <FiBookOpen className='size-3.5 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
                <span>All Books</span>
              </div>
              <ShelfCount value={shelfCounts?.all} className='text-[#302821] dark:text-[#faf3e6]' />
            </Link>

            {collections.map(({ id, label }, index) => {
              const Icon = [FiCpu, FiCode, FiBookmark, FiCheckCircle][index % 4];
              const isDropTarget = dropTargetShelf === id;
              return (
                <Link
                  key={id}
                  href={`/admin/books?shelf=${id}`}
                  aria-current={router.query.shelf === id ? 'page' : undefined}
                  data-shelf-dropzone={id}
                  onDragOver={(event) => {
                    if (!isBooks || !event.dataTransfer?.types?.includes(BOOK_DRAG_MIME)) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    if (dropTargetShelf !== id) setDropTargetShelf(id);
                  }}
                  onDragLeave={() => {
                    if (dropTargetShelf === id) setDropTargetShelf(null);
                  }}
                  onDrop={(event) => {
                    if (!isBooks) return;
                    const bookId = event.dataTransfer?.getData(BOOK_DRAG_MIME);
                    setDropTargetShelf(null);
                    if (!bookId) return;
                    event.preventDefault();
                    window.dispatchEvent(new CustomEvent(MOVE_BOOK_EVENT, { detail: { bookId, shelfId: id } }));
                  }}
                  className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] ${
                    isDropTarget
                      ? 'border border-dashed border-[#d38b30] bg-[#d38b30]/20 font-semibold text-[#8d422b] dark:text-[#f2b799]'
                      : router.query.shelf === id
                        ? 'bg-[#145b43]/12 font-semibold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                        : 'text-[#302821] hover:bg-[#dfd7c8]/50 dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
                  }`}
                >
                  <div className='flex min-w-0 items-center gap-2'>
                    <Icon className='size-3.5 shrink-0 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
                    <span className='truncate'>{label}</span>
                  </div>
                  <ShelfCount value={shelfCounts?.[id]} className='text-[#302821] dark:text-[#faf3e6]' />
                </Link>
              );
            })}
            {/* Wishlist is a reading status, not a collection, so it filters by status instead of shelf. */}
            <Link
              href='/admin/books?status=wishlist'
              aria-current={router.query.status === 'wishlist' ? 'page' : undefined}
              className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] ${
                router.query.status === 'wishlist'
                  ? 'bg-[#d38b30]/15 font-semibold text-[#8d422b] dark:bg-[#f2b799]/15 dark:text-[#f2b799]'
                  : 'text-[#302821] hover:bg-[#dfd7c8]/50 dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
              }`}
            >
              <div className='flex min-w-0 items-center gap-2'>
                <FiBookmark className='size-3.5 shrink-0 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
                <span className='truncate'>Wishlist</span>
              </div>
              <ShelfCount value={shelfCounts?.wishlist} className='text-[#302821] dark:text-[#faf3e6]' />
            </Link>
          </div>
        )}

        {/* ARTICLES DOMAIN TREE */}
        {isOverview && (
          <div className='space-y-1'>
            <div className='px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
              Articles
            </div>
            <Link
              href='/admin/articles/new'
              className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] ${
                currentPath === '/admin/articles/new'
                  ? 'bg-[#145b43]/12 font-semibold text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                  : 'text-[#302821] hover:bg-[#dfd7c8]/50 dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
              }`}
            >
              <div className='flex items-center gap-2'>
                <FiEdit3 className='size-3.5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                <span>Write Article</span>
              </div>
              <FiChevronRight
                className='size-3 text-[#635648] opacity-0 group-hover:opacity-100 transition dark:text-[#c9bbaa]'
                aria-hidden='true'
              />
            </Link>

            <Link
              href='/blog'
              target='_blank'
              rel='noopener noreferrer'
              className='group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#635648] hover:bg-[#dfd7c8]/50 hover:text-[#302821] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] transition'
            >
              <div className='flex items-center gap-2'>
                <FiList className='size-3.5' aria-hidden='true' />
                <span>Published Articles</span>
              </div>
            </Link>
          </div>
        )}

        {/* ISSUEBOARD DOMAIN TREE */}
        {(isIssues || isOverview) && (
          <div className='space-y-1'>
            <div className='px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
              Issueboard Workspace
            </div>
            <Link
              href='/admin/issues'
              className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] ${
                currentPath === '/admin/issues' && !router.query.view
                  ? 'bg-[#d38b30]/15 font-semibold text-[#8d422b] dark:bg-[#f2b799]/15 dark:text-[#f2b799]'
                  : 'text-[#302821] hover:bg-[#dfd7c8]/50 dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
              }`}
            >
              <div className='flex items-center gap-2'>
                <FiLayers className='size-3.5 text-[#8d422b] dark:text-[#f2b799]' aria-hidden='true' />
                <span>Active Sprint Board</span>
              </div>
            </Link>

            <Link
              href='/admin/issues?view=backlog'
              className='group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#635648] hover:bg-[#dfd7c8]/50 hover:text-[#302821] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] transition'
            >
              <div className='flex items-center gap-2'>
                <FiFolder className='size-3.5 text-[#8d422b] dark:text-[#f2b799]' aria-hidden='true' />
                <span>Backlog &amp; Epics</span>
              </div>
            </Link>

            <Link
              href='/admin/issues?view=reports'
              className='group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#635648] hover:bg-[#dfd7c8]/50 hover:text-[#302821] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#d38b30] dark:text-[#c9bbaa] dark:hover:bg-[#2f302b] dark:hover:text-[#faf3e6] transition'
            >
              <div className='flex items-center gap-2'>
                <FiTrendingUp className='size-3.5 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                <span>Velocity &amp; Reports</span>
              </div>
            </Link>
          </div>
        )}
      </div>

      {/* Footer System Status */}
      <div className='border-t border-[#dfd7c8] p-3 text-[11px] text-[#635648] dark:border-[#463f37] dark:text-[#c9bbaa]'>
        <div className='flex items-center justify-between'>
          <span className='inline-flex items-center gap-1.5 font-medium text-[#302821] dark:text-[#faf3e6]'>
            <span
              className={`size-2 rounded-full ${(SYNC_LABELS[syncState] || SYNC_LABELS.ok).dot}`}
              aria-hidden='true'
            />
            {syncState ? SYNC_LABELS[syncState].text : 'Supabase Live'}
          </span>
          {APP_VERSION && (
            <span className='font-mono text-[11px] text-[#635648] dark:text-[#c9bbaa]'>v{APP_VERSION}</span>
          )}
        </div>
      </div>
    </aside>
  );
};

export default AdminContextSidebar;
