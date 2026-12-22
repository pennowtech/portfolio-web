import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import AdminLayout from '@components/admin/AdminLayout';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';
import { loadAdminOverview } from '@utils/admin/overviewData';
import { getServerSession } from 'next-auth/next';
import { FiAlertCircle, FiArrowRight, FiBookOpen, FiEdit3, FiPlus, FiSearch, FiTrello } from 'react-icons/fi';
import { openAdminSearch } from '@utils/admin/adminSearchData';
import { toBookCard } from '@utils/admin/bookCard';
import { lastOpenedBookId } from '@utils/books/lastOpenedBook';

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-3 focus-visible:outline-[#d38b30] focus-visible:outline-offset-2';

const formatShortDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

const statusBadgeClass = (category) => {
  if (category === 'in_progress') {
    return 'border-[#d38b30]/40 bg-[#d38b30]/12 text-[#8d422b] dark:border-[#f2b799]/35 dark:bg-[#f2b799]/10 dark:text-[#f2b799]';
  }
  return 'border-[#dfd7c8] bg-[#f7f1e3] text-[#635648] dark:border-[#463f37] dark:bg-[#272823] dark:text-[#c9bbaa]';
};

const bookStatusLabel = (status) => {
  if (status === 'wishlist') return 'Wishlist';
  if (status === 'shelved') return 'On shelf';
  if (status === 'queued') return 'Queued';
  if (status === 'reading') return 'Reading';
  if (status === 'completed') return 'Completed';
  return 'New';
};

const StackedMetricBar = ({ title, doneLabel, openLabel, doneCount, openCount, totalCount }) => {
  const safeTotal = Math.max(0, totalCount);
  const donePct = safeTotal > 0 ? Math.round((doneCount / safeTotal) * 100) : 0;
  const openPct = safeTotal > 0 ? Math.max(0, 100 - donePct) : 0;

  return (
    <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3.5 dark:border-[#463f37] dark:bg-[#191a18]'>
      <div className='mb-2 flex items-center justify-between gap-2 text-xs font-semibold text-[#302821] dark:text-[#faf3e6]'>
        <span>{title}</span>
        <span className='font-mono tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
          {safeTotal > 0 ? `${doneCount} / ${safeTotal}` : 'No items yet'}
        </span>
      </div>
      <div
        className='flex h-2.5 w-full overflow-hidden rounded-full bg-[#dfd7c8] dark:bg-[#463f37]'
        role='img'
        aria-label={
          safeTotal > 0
            ? `${title}: ${doneLabel} ${doneCount}, ${openLabel} ${openCount}, Total ${safeTotal}`
            : `${title}: No items yet`
        }
      >
        {donePct > 0 && <div className='h-full bg-[#145b43] dark:bg-[#88dbb6]' style={{ width: `${donePct}%` }} />}
        {openPct > 0 && <div className='h-full bg-[#d38b30] dark:bg-[#f2b799]' style={{ width: `${openPct}%` }} />}
      </div>
      <div className='mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#635648] dark:text-[#c9bbaa]'>
        <span className='inline-flex items-center gap-1.5'>
          <span className='size-2 rounded-full bg-[#145b43] dark:bg-[#88dbb6]' aria-hidden='true' />
          {doneLabel} ({doneCount})
        </span>
        <span className='inline-flex items-center gap-1.5'>
          <span className='size-2 rounded-full bg-[#d38b30] dark:bg-[#f2b799]' aria-hidden='true' />
          {openLabel} ({openCount})
        </span>
      </div>
    </div>
  );
};

export const AdminOverviewPage = ({ adminEmail, overview }) => {
  const router = useRouter();
  const { articles, issues, books: overviewBooks, generatedAt } = overview;
  // Like the phone library: the ebook you opened last in this browser takes
  // the featured slot, ready to continue, over whatever the server picked.
  const [lastOpened, setLastOpened] = useState(null);
  useEffect(() => {
    const id = lastOpenedBookId();
    if (!id || id === overviewBooks.currentlyReading?.id || !(overviewBooks.readableBookIds || []).includes(id)) return;
    let cancelled = false;
    fetch(`/api/admin/books/${encodeURIComponent(id)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!cancelled && payload?.book) setLastOpened({ ...toBookCard(payload.book), recent: true });
      })
      .catch(() => {
        // keep the server's pick
      });
    return () => {
      cancelled = true;
    };
  }, [overviewBooks]);
  const books = lastOpened
    ? {
        ...overviewBooks,
        currentlyReading: lastOpened,
        upNext: (overviewBooks.upNext || []).filter((book) => book.id !== lastOpened.id)
      }
    : overviewBooks;
  const [articleFilter, setArticleFilter] = useState('all');
  const [selectedProjectKey, setSelectedProjectKey] = useState(issues.defaultProjectKey || '');

  const issueProjects = issues.projects || [];
  const activeIssueboard = issueProjects.find((p) => p.project.key === selectedProjectKey) || issueProjects[0] || null;

  const snapshotDate = formatShortDate(generatedAt);
  const filteredArticles = (articles.rows || []).filter((row) => {
    if (articleFilter === 'published') return row.published;
    if (articleFilter === 'draft') return !row.published;
    return true;
  });

  const articleHref = (row) => `/admin/articles/${encodeURIComponent(row.id)}`;

  return (
    <AdminLayout
      adminEmail={adminEmail}
      title='Admin Overview | SinghBuildsTech'
      description='Overview of bookshelf reading, active issues, and published/draft articles.'
    >
      <div className='mx-auto max-w-7xl px-4 py-3 sm:p-6 lg:p-8'>
        {/* Top Bar */}
        <header className='mb-6 flex flex-col gap-4 border-b border-[#dfd7c8] pb-5 dark:border-[#463f37] sm:flex-row sm:items-end sm:justify-between'>
          <div>
            <h1
              className='text-[clamp(27px,4vw,34px)] font-normal leading-tight tracking-[-0.03em] text-[#302821] dark:text-[#faf3e6]'
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              Admin Overview
            </h1>
            <p className='mt-1 text-sm text-[#635648] dark:text-[#c9bbaa]'>
              Bookshelf, Issueboard, and Articles
              {snapshotDate ? ` · ${snapshotDate}` : ''}
            </p>
          </div>

          <div className='flex flex-wrap items-center gap-2.5'>
            <button
              type='button'
              onClick={openAdminSearch}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#dfd7c8] bg-[#f7f1e3] px-3.5 text-sm font-medium text-[#302821] transition hover:border-[#8d422b]/40 dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#faf3e6] ${FOCUS_RING}`}
            >
              <FiSearch className='size-4 text-[#635648] dark:text-[#c9bbaa]' aria-hidden='true' />
              <span>Search</span>
              <kbd className='hidden rounded border border-[#dfd7c8] px-1.5 py-0.5 font-mono text-[11px] text-[#635648] dark:border-[#463f37] dark:text-[#c9bbaa] sm:inline'>
                Ctrl K
              </kbd>
            </button>

            <Link
              href='/admin/articles/new'
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#145b43] px-4 text-sm font-semibold text-white transition hover:bg-[#104a36] ${FOCUS_RING}`}
            >
              <FiPlus className='size-4' aria-hidden='true' />
              <span>Write Article</span>
            </Link>
          </div>
        </header>

        {/* 3-Column Bento: 1. Bookshelf, 2. Issueboard, 3. Articles */}
        <div className='grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start'>
          {/* COLUMN 1: BOOKSHELF (FIRST) */}
          <section
            aria-labelledby='heading-books'
            className='flex flex-col gap-4 rounded-2xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-4 dark:border-[#463f37] dark:bg-[#21221f] sm:p-5'
          >
            <div className='flex items-center justify-between gap-2'>
              <h2
                id='heading-books'
                className='flex items-center gap-2 text-lg font-normal text-[#302821] dark:text-[#faf3e6]'
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                <FiBookOpen className='size-4 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                Bookshelf
              </h2>
              <Link
                href='/admin/books'
                className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
              >
                <span>Library ({books.totalCount})</span>
                <FiArrowRight className='size-3.5' aria-hidden='true' />
              </Link>
            </div>

            {books.status === 'error' ? (
              <div
                role='status'
                className='flex items-start gap-2.5 rounded-xl border border-[#8d422b]/30 bg-[#8d422b]/10 p-3.5 text-sm text-[#8d422b] dark:border-[#f2b799]/30 dark:bg-[#f2b799]/10 dark:text-[#f2b799]'
              >
                <FiAlertCircle className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                <div>
                  <p className='font-medium'>{books.error}</p>
                  <Link
                    href='/admin/books'
                    className={`mt-1 inline-flex min-h-[44px] items-center text-xs font-semibold underline ${FOCUS_RING}`}
                  >
                    Open Bookshelf
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {/* Currently Reading Hero (mimicking MobileBookshelf.jsx hero) */}
                {books.currentlyReading ? (
                  <div className='flex items-center gap-4 rounded-xl bg-[#47251f] p-4 text-[#fff6e3]'>
                    <Link
                      href={`/admin/books/${encodeURIComponent(books.currentlyReading.id)}`}
                      className={`w-[76px] shrink-0 -rotate-3 overflow-hidden rounded-md border border-[#fff6e3]/20 bg-[#1c4736] shadow-[4px_8px_14px_rgba(0,0,0,0.35)] transition hover:rotate-0 ${FOCUS_RING}`}
                    >
                      <div className='aspect-[2/3] w-full'>
                        {books.currentlyReading.coverUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={books.currentlyReading.coverUrl}
                            alt={books.currentlyReading.title}
                            className='h-full w-full object-cover'
                          />
                        ) : (
                          <div className='flex h-full flex-col justify-between p-2 text-[#fff6e3]'>
                            <span className='text-[8px] uppercase tracking-wider opacity-75'>
                              {books.currentlyReading.formatLabel}
                            </span>
                            <span
                              className='line-clamp-3 text-[11px] leading-tight'
                              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                            >
                              {books.currentlyReading.title}
                            </span>
                          </div>
                        )}
                      </div>
                    </Link>

                    <div className='min-w-0 flex-1'>
                      <div className='text-[11px] text-[#fff6e3]/80'>
                        {books.currentlyReading.recent
                          ? 'Recently opened'
                          : books.currentlyReading.status === 'reading'
                            ? 'Currently reading'
                            : 'Featured book'}{' '}
                        · {books.currentlyReading.formatLabel}
                      </div>
                      <h3
                        className='mt-0.5 line-clamp-2 text-base font-normal leading-snug text-[#fff6e3]'
                        style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                      >
                        {books.currentlyReading.title}
                      </h3>
                      <p className='truncate text-xs text-[#fff6e3]/80'>
                        {books.currentlyReading.author || books.currentlyReading.shelf}
                      </p>
                      {books.currentlyReading.progress > 0 && (
                        <div className='mt-2 flex items-center gap-2'>
                          <div className='h-1.5 flex-1 overflow-hidden rounded-full bg-[#fff6e3]/20'>
                            <div
                              className='h-full rounded-full bg-[#88dbb6]'
                              style={{ width: `${books.currentlyReading.progress}%` }}
                            />
                          </div>
                          <span className='font-mono text-[11px] tabular-nums text-[#fff6e3]/90'>
                            {books.currentlyReading.progress}%
                          </span>
                        </div>
                      )}
                      <Link
                        href={books.currentlyReading.readHref}
                        className={`mt-2.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#fcf8ef] px-3.5 text-xs font-bold text-[#302821] transition hover:bg-white ${FOCUS_RING}`}
                      >
                        <span>
                          {/* Like the phone library: an ebook that opens in the reader picks up where you left off. */}
                          {books.currentlyReading.canRead ? 'Continue reading' : 'Open book'}
                        </span>
                        <FiArrowRight className='size-3.5' aria-hidden='true' />
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 text-sm text-[#635648] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
                    <p>Your bookshelf is empty.</p>
                    <Link
                      href='/admin/books/add-from-device'
                      className={`mt-2 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
                    >
                      Add books from this device <FiArrowRight className='size-3.5' aria-hidden='true' />
                    </Link>
                  </div>
                )}

                {/* Paper Books / eBooks / Completed Stats */}
                <div className='grid grid-cols-3 gap-2'>
                  <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3 dark:border-[#463f37] dark:bg-[#191a18]'>
                    <div className='text-[11px] text-[#635648] dark:text-[#c9bbaa]'>Paper Books</div>
                    <div className='mt-0.5 text-xl font-semibold tabular-nums text-[#302821] dark:text-[#faf3e6]'>
                      {books.paperCount}
                    </div>
                  </div>
                  <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3 dark:border-[#463f37] dark:bg-[#191a18]'>
                    <div className='text-[11px] text-[#635648] dark:text-[#c9bbaa]'>eBooks</div>
                    <div className='mt-0.5 text-xl font-semibold tabular-nums text-[#8d422b] dark:text-[#f2b799]'>
                      {books.ebookCount}
                    </div>
                  </div>
                  <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3 dark:border-[#463f37] dark:bg-[#191a18]'>
                    <div className='text-[11px] text-[#635648] dark:text-[#c9bbaa]'>Completed</div>
                    <div className='mt-0.5 text-xl font-semibold tabular-nums text-[#145b43] dark:text-[#88dbb6]'>
                      {books.completedCount}
                    </div>
                  </div>
                </div>

                {/* Wishlist / Queued / Newly Added Books */}
                {books.upNext.length > 0 && (
                  <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3.5 dark:border-[#463f37] dark:bg-[#191a18]'>
                    <div className='mb-2.5 flex items-center justify-between'>
                      <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
                        Wishlist, Queued &amp; Recent
                      </h3>
                    </div>
                    <div className='grid grid-cols-2 gap-2.5'>
                      {books.upNext.map((book) => (
                        <Link
                          key={book.id}
                          href={`/admin/books/${encodeURIComponent(book.id)}`}
                          className={`group flex flex-col justify-between rounded-lg border border-[#dfd7c8] bg-[#f7f1e3]/70 p-2 transition hover:border-[#145b43] dark:border-[#463f37] dark:bg-[#21221f] ${FOCUS_RING}`}
                        >
                          <div className='relative aspect-[2/3] w-full overflow-hidden rounded-md border border-[#dfd7c8] bg-[#21221f] dark:border-[#463f37]'>
                            {book.coverUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={book.coverUrl}
                                alt=''
                                loading='lazy'
                                className='h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]'
                              />
                            ) : (
                              <div className='flex h-full flex-col justify-between bg-[#21221f] p-2.5 text-[#faf3e6]'>
                                <span className='text-[9px] uppercase tracking-wider text-[#c9bbaa]'>{book.shelf}</span>
                                <span
                                  className='line-clamp-3 text-xs leading-snug'
                                  style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                                >
                                  {book.title}
                                </span>
                                <span className='truncate text-[10px] text-[#c9bbaa]'>
                                  {book.author || book.formatLabel}
                                </span>
                              </div>
                            )}
                            <span className='absolute left-1.5 top-1.5 rounded-full bg-[#191a18]/85 px-2 py-0.5 text-[10px] font-semibold text-[#faf3e6]'>
                              {bookStatusLabel(book.status)}
                            </span>
                          </div>
                          <div className='mt-2 min-w-0'>
                            <p className='truncate text-xs font-semibold text-[#302821] dark:text-[#faf3e6]'>
                              {book.title}
                            </p>
                            <p className='truncate text-[11px] text-[#635648] dark:text-[#c9bbaa]'>
                              {book.author || book.formatLabel}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {/* Top Shelves */}
                {books.topShelves.length > 0 && (
                  <div className='flex flex-wrap gap-2'>
                    {books.topShelves.map((s) => (
                      <Link
                        key={s.key}
                        href={`/admin/books?shelf=${encodeURIComponent(s.key)}`}
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#dfd7c8] bg-[#fcf8ef] px-3 text-xs font-medium text-[#302821] transition hover:border-[#145b43] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] sm:min-h-[34px] ${FOCUS_RING}`}
                      >
                        <span>{s.label}</span>
                        <span className='font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
                          {s.count}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* COLUMN 2: ISSUEBOARD WORKSPACE */}
          <section
            aria-labelledby='heading-issues'
            className='flex flex-col gap-4 rounded-2xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-4 dark:border-[#463f37] dark:bg-[#21221f] sm:p-5'
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='flex items-center gap-2'>
                <h2
                  id='heading-issues'
                  className='flex items-center gap-2 text-lg font-normal text-[#302821] dark:text-[#faf3e6]'
                  style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                >
                  <FiTrello className='size-4 text-[#8d422b] dark:text-[#f2b799]' aria-hidden='true' />
                  Issueboard
                </h2>
                {issueProjects.length > 1 ? (
                  <select
                    aria-label='Select Issueboard project'
                    value={activeIssueboard?.project.key || ''}
                    onChange={(e) => setSelectedProjectKey(e.target.value)}
                    className={`min-h-[44px] min-w-0 max-w-full rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] px-2 py-1 font-mono text-xs font-semibold text-[#302821] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#faf3e6] sm:min-h-[36px] ${FOCUS_RING}`}
                  >
                    {issueProjects.map((entry) => (
                      <option key={entry.project.key} value={entry.project.key}>
                        {entry.project.key} — {entry.project.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  activeIssueboard?.project && (
                    <span className='rounded-md border border-[#dfd7c8] bg-[#fcf8ef] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#635648] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
                      {activeIssueboard.project.key}
                    </span>
                  )
                )}
              </div>
              <Link
                href={
                  activeIssueboard?.project
                    ? `/admin/issues?project=${encodeURIComponent(activeIssueboard.project.key)}`
                    : '/admin/issues'
                }
                className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
              >
                <span>Open Board</span>
                <FiArrowRight className='size-3.5' aria-hidden='true' />
              </Link>
            </div>

            {issues.status === 'error' ? (
              <div
                role='status'
                className='flex items-start gap-2.5 rounded-xl border border-[#8d422b]/30 bg-[#8d422b]/10 p-3.5 text-sm text-[#8d422b] dark:border-[#f2b799]/30 dark:bg-[#f2b799]/10 dark:text-[#f2b799]'
              >
                <FiAlertCircle className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                <div>
                  <p className='font-medium'>{issues.error}</p>
                  <Link
                    href='/admin/issues'
                    className={`mt-1 inline-flex min-h-[44px] items-center text-xs font-semibold underline ${FOCUS_RING}`}
                  >
                    Open Issueboard
                  </Link>
                </div>
              </div>
            ) : !activeIssueboard ? (
              <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-4 text-sm text-[#635648] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'>
                No active Issueboard projects found.
              </div>
            ) : (
              <>
                {/* Issues (Bugs & Tasks): Total vs Closed/Fixed */}
                <StackedMetricBar
                  title='Issues (Bugs & Tasks)'
                  doneLabel='Closed / Fixed'
                  openLabel='Open'
                  doneCount={activeIssueboard.issueStats.closed}
                  openCount={activeIssueboard.issueStats.open}
                  totalCount={activeIssueboard.issueStats.total}
                />

                {/* Features (Stories & Epics): Total vs Implemented */}
                <StackedMetricBar
                  title='Features (Stories & Epics)'
                  doneLabel='Implemented'
                  openLabel='Remaining'
                  doneCount={activeIssueboard.featureStats.implemented}
                  openCount={activeIssueboard.featureStats.remaining}
                  totalCount={activeIssueboard.featureStats.total}
                />

                {/* Active Sprint + Open Queue */}
                <div className='rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] p-3.5 dark:border-[#463f37] dark:bg-[#191a18]'>
                  <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                    <h3 className='text-xs font-semibold uppercase tracking-wider text-[#635648] dark:text-[#c9bbaa]'>
                      {activeIssueboard.activeSprint
                        ? `${activeIssueboard.activeSprint.name} · Open Queue`
                        : 'Open Queue'}
                    </h3>
                    <span className='text-xs tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
                      {activeIssueboard.counts.queueOpen > activeIssueboard.issues.length
                        ? `Top ${activeIssueboard.issues.length} of ${activeIssueboard.counts.queueOpen} open`
                        : `${activeIssueboard.counts.queueOpen ?? activeIssueboard.issues.length} open`}
                    </span>
                  </div>

                  {activeIssueboard.issues.length === 0 ? (
                    <p className='py-3 text-sm text-[#635648] dark:text-[#c9bbaa]'>
                      No open issues in {activeIssueboard.project.key}.
                    </p>
                  ) : (
                    <div className='divide-y divide-[#dfd7c8] dark:divide-[#463f37]'>
                      {activeIssueboard.issues.map((issue) => (
                        <Link
                          key={issue.id}
                          href={`/admin/issues?issue=${encodeURIComponent(issue.key)}`}
                          className={`flex min-h-[44px] flex-col gap-1 py-2.5 transition hover:opacity-80 ${FOCUS_RING}`}
                        >
                          <div className='flex items-start justify-between gap-2'>
                            <span className='text-sm font-medium text-[#302821] dark:text-[#faf3e6]'>
                              <span className='mr-1.5 font-mono text-xs text-[#635648] dark:text-[#c9bbaa]'>
                                {issue.key}
                              </span>
                              {issue.title}
                            </span>
                          </div>
                          <div className='flex flex-wrap items-center gap-1.5'>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(issue.statusCategory)}`}
                            >
                              {issue.statusName}
                            </span>
                            {issue.priority && (
                              <span className='text-[11px] capitalize text-[#635648] dark:text-[#c9bbaa]'>
                                {issue.priority}
                              </span>
                            )}
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>

          {/* COLUMN 3: ARTICLES (LAST — TABULAR PUBLISHED + DRAFTS) */}
          <section
            aria-labelledby='heading-articles'
            className='flex flex-col gap-4 rounded-2xl border border-[#dfd7c8] bg-[#f7f1e3]/70 p-4 dark:border-[#463f37] dark:bg-[#21221f] sm:p-5'
          >
            <div className='flex items-center justify-between gap-2'>
              <h2
                id='heading-articles'
                className='flex items-center gap-2 text-lg font-normal text-[#302821] dark:text-[#faf3e6]'
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                <FiEdit3 className='size-4 text-[#145b43] dark:text-[#88dbb6]' aria-hidden='true' />
                Articles
              </h2>
              <Link
                href='/admin/articles'
                className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
              >
                <span>All ({articles.totalCount})</span>
                <FiArrowRight className='size-3.5' aria-hidden='true' />
              </Link>
            </div>

            {articles.status === 'error' ? (
              <div
                role='status'
                className='flex items-start gap-2.5 rounded-xl border border-[#8d422b]/30 bg-[#8d422b]/10 p-3.5 text-sm text-[#8d422b] dark:border-[#f2b799]/30 dark:bg-[#f2b799]/10 dark:text-[#f2b799]'
              >
                <FiAlertCircle className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
                <div>
                  <p className='font-medium'>{articles.error}</p>
                  <Link
                    href='/admin/articles'
                    className={`mt-1 inline-flex min-h-[44px] items-center text-xs font-semibold underline ${FOCUS_RING}`}
                  >
                    Open Articles Studio
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div role='tablist' aria-label='Filter articles by status' className='flex flex-wrap gap-2'>
                  {[
                    { id: 'all', label: `All (${articles.totalCount})` },
                    { id: 'published', label: `Published (${articles.publishedCount})` },
                    { id: 'draft', label: `Drafts (${articles.draftCount})` }
                  ].map((tab) => {
                    const active = articleFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type='button'
                        role='tab'
                        aria-selected={active}
                        onClick={() => setArticleFilter(tab.id)}
                        className={`min-h-[44px] rounded-full border px-3 text-xs font-semibold transition sm:min-h-[34px] ${FOCUS_RING} ${
                          active
                            ? 'border-[#145b43] bg-[#145b43] text-white dark:border-[#88dbb6] dark:bg-[#88dbb6] dark:text-[#191a18]'
                            : 'border-[#dfd7c8] bg-[#fcf8ef] text-[#635648] hover:border-[#145b43] dark:border-[#463f37] dark:bg-[#191a18] dark:text-[#c9bbaa]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role='tabpanel'
                  className='overflow-x-auto rounded-xl border border-[#dfd7c8] bg-[#fcf8ef] dark:border-[#463f37] dark:bg-[#191a18]'
                >
                  {filteredArticles.length === 0 ? (
                    <div className='p-4 text-sm text-[#635648] dark:text-[#c9bbaa]'>
                      <p>No articles match this filter.</p>
                      <Link
                        href='/admin/articles/new'
                        className={`mt-2 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#145b43] hover:underline dark:text-[#88dbb6] ${FOCUS_RING}`}
                      >
                        Write a new article <FiArrowRight className='size-3.5' aria-hidden='true' />
                      </Link>
                    </div>
                  ) : (
                    <table className='w-full border-collapse text-left text-xs'>
                      <thead>
                        <tr className='border-b border-[#dfd7c8] bg-[#f7f1e3]/80 text-[11px] uppercase tracking-wider text-[#635648] dark:border-[#463f37] dark:bg-[#21221f] dark:text-[#c9bbaa]'>
                          <th className='px-3 py-2.5 font-semibold'>Title</th>
                          <th className='px-2 py-2.5 font-semibold'>Status</th>
                          <th className='px-3 py-2.5 text-right font-semibold'>Updated</th>
                        </tr>
                      </thead>
                      <tbody className='divide-y divide-[#dfd7c8] dark:divide-[#463f37]'>
                        {filteredArticles.map((row) => {
                          const href = articleHref(row);
                          return (
                            <tr
                              key={row.id}
                              onClick={() => router.push(href)}
                              className='cursor-pointer transition hover:bg-[#f7f1e3]/70 dark:hover:bg-[#21221f]'
                            >
                              <td className='px-3 py-1.5'>
                                <Link
                                  href={href}
                                  onClick={(e) => e.stopPropagation()}
                                  className={`flex min-h-[44px] flex-col justify-center font-semibold text-[#302821] hover:underline dark:text-[#faf3e6] ${FOCUS_RING}`}
                                >
                                  <span>{row.title}</span>
                                  <span className='text-[11px] font-normal text-[#635648] dark:text-[#c9bbaa]'>
                                    {row.category}
                                  </span>
                                </Link>
                              </td>
                              <td className='px-2 py-2.5 align-middle'>
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    row.published
                                      ? 'bg-[#145b43]/12 text-[#145b43] dark:bg-[#88dbb6]/15 dark:text-[#88dbb6]'
                                      : 'bg-[#8d422b]/12 text-[#8d422b] dark:bg-[#f2b799]/15 dark:text-[#f2b799]'
                                  }`}
                                >
                                  {row.published ? 'Published' : 'Draft'}
                                </span>
                              </td>
                              <td className='whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-[#635648] dark:text-[#c9bbaa]'>
                                {row.updatedDate || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </AdminLayout>
  );
};

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');

  if (isIssueboardDevAuthBypassEnabled()) {
    const overview = await loadAdminOverview();
    return { props: { adminEmail: issueboardDevIdentity, overview } };
  }

  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) {
      return { redirect: { destination: '/admin/login', permanent: false } };
    }
    const overview = await loadAdminOverview();
    return { props: { adminEmail: session?.user?.email || '', overview } };
  } catch (error) {
    console.error('Admin session verification failed:', error?.message || error);
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};

export default AdminOverviewPage;
