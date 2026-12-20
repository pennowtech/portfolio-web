import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { getServerSession } from 'next-auth/next';
import { FiArrowLeft, FiBookOpen, FiChevronRight } from 'react-icons/fi';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled } from '@utils/issueboardAuth';
import { fetchBook } from '@utils/books/bookApi';
import { MarkdownMessage } from '@components/admin/books/ai/MarkdownMessage';
import { BookAiProvider } from '@components/admin/books/ai/BookAiContext';
import BookAiPanel from '@components/admin/books/ai/BookAiPanel';
import SaveToBookModal from '@components/admin/books/study/SaveToBookModal';
import ReaderAiModelControl from '@components/admin/books/reader/ReaderAiModelControl';

// A simple, clean reading view for a Study Book's chapters (plain markdown,
// no uploaded file) -- same reading "feel" as the EPUB/PDF reader
// (centered serif column, light/dark page background) without its
// file-loading machinery, which is built entirely around an actual
// uploaded file and would be the wrong thing to extend for this. No
// highlight/notes/translate here yet -- those live on the file-based
// reader for now; this is deliberately just a clean read.
export default function StudyReadPage() {
  const router = useRouter();
  const bookId = typeof router.query.bookId === 'string' ? router.query.bookId : '';
  const [book, setBook] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveDraftContent, setSaveDraftContent] = useState('');

  useEffect(() => {
    if (!bookId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const [bookData, chaptersRes] = await Promise.all([
          fetchBook(bookId),
          fetch(`/api/admin/books/study/chapters?bookId=${encodeURIComponent(bookId)}`).then((r) => r.json())
        ]);
        if (cancelled) return;
        if (!bookData) throw new Error('Study Book not found.');
        if (!chaptersRes?.ok) throw new Error(chaptersRes?.message || 'Could not load chapters.');
        setBook(bookData);
        setChapters(chaptersRes.chapters || []);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load this Study Book.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  // Tracks whichever chapter section is most visible, so "what's this
  // chapter about" grounds on wherever the user has scrolled to -- read
  // fresh at send time via the ref, not state, so scrolling never
  // re-renders the page.
  const currentChapterRef = useRef(null);
  useEffect(() => {
    if (!chapters.length) return undefined;
    const titleById = new Map(chapters.map((c, i) => [`chapter-${c.id}`, `Chapter ${i + 1}: ${c.title}`]));
    const sections = [...titleById.keys()].map((id) => document.getElementById(id)).filter(Boolean);
    if (!sections.length) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const mostVisible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (mostVisible) currentChapterRef.current = titleById.get(mostVisible.target.id) || null;
      },
      { rootMargin: '-80px 0px -60% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] }
    );
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [chapters]);
  const getReadingPosition = useCallback(() => currentChapterRef.current, []);

  return (
    <BookAiProvider
      focusedBook={book}
      getReadingPosition={getReadingPosition}
      onSaveMessage={(content) => {
        setSaveDraftContent(content);
        setSaveModalOpen(true);
      }}
    >
      <div className='min-h-screen bg-[#fffdf8] text-[#1f1a14] dark:bg-[#0f0d0b] dark:text-[#e7e2da]'>
        <header className='sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-black/10 bg-[#fffdf8]/95 px-4 py-2.5 backdrop-blur dark:border-white/10 dark:bg-[#0f0d0b]/95'>
          <div className='flex min-w-0 items-center gap-2'>
            <Link
              href={bookId ? `/admin/books/${encodeURIComponent(bookId)}` : '/admin/books/study'}
              className='inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 text-xs font-semibold hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5'
            >
              <FiArrowLeft className='size-3.5' /> Back
            </Link>
            <h1 className='truncate text-sm font-bold'>{book?.title || 'Study Book'}</h1>
          </div>
          <div className='flex shrink-0 items-center gap-2'>
            <ReaderAiModelControl />
            {book?.author && <p className='text-xs opacity-60'>{book.author}</p>}
          </div>
        </header>

        <main className='mx-auto flex max-w-5xl gap-8 px-4 py-8 sm:px-8'>
          {chapters.length > 1 && (
            <nav className='hidden w-48 shrink-0 lg:block'>
              <p className='mb-2 text-[10px] font-bold uppercase tracking-wider opacity-50'>Chapters</p>
              <ol className='space-y-1'>
                {chapters.map((c, i) => (
                  <li key={c.id}>
                    <a
                      href={`#chapter-${c.id}`}
                      className='flex items-start gap-1 text-xs leading-snug opacity-70 hover:opacity-100 hover:underline'
                    >
                      <FiChevronRight className='mt-0.5 size-3 shrink-0' />
                      <span className='truncate'>
                        {i + 1}. {c.title}
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          <article className='min-w-0 flex-1'>
            {loading && <p className='text-sm opacity-60'>Opening book…</p>}
            {error && !loading && (
              <p role='alert' className='text-sm font-medium text-rose-600 dark:text-rose-400'>
                {error}
              </p>
            )}
            {!loading && !error && chapters.length === 0 && (
              <div className='rounded-2xl border border-dashed border-black/15 p-8 text-center dark:border-white/15'>
                <FiBookOpen className='mx-auto mb-2 size-6 opacity-40' />
                <p className='text-sm opacity-60'>
                  This Study Book has no chapters yet. Add one from{' '}
                  <Link href='/admin/books/study' className='underline'>
                    AI Study Studio
                  </Link>
                  .
                </p>
              </div>
            )}
            {!loading &&
              !error &&
              chapters.map((chapter, i) => (
                <section
                  key={chapter.id}
                  id={`chapter-${chapter.id}`}
                  className='scroll-mt-16 border-b border-black/10 pb-10 pt-2 last:border-0 dark:border-white/10'
                  style={{ fontFamily: "Georgia,'Iowan Old Style',serif", lineHeight: 1.7 }}
                >
                  <h2 className='mb-4 text-lg font-bold'>
                    {i + 1}. {chapter.title}
                  </h2>
                  <div className='prose prose-sm max-w-none dark:prose-invert prose-headings:font-bold'>
                    <MarkdownMessage content={chapter.contentMd} />
                  </div>
                </section>
              ))}
          </article>
        </main>
      </div>
      <BookAiPanel />
      <SaveToBookModal
        isOpen={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        studyBooks={book ? [book] : []}
        defaultBookId={book?.id || ''}
        initialContent={saveDraftContent}
        onSaved={() => {
          fetch(`/api/admin/books/study/chapters?bookId=${encodeURIComponent(bookId)}`)
            .then((r) => r.json())
            .then((data) => data?.ok && setChapters(data.chapters || []))
            .catch(() => {});
        }}
      />
    </BookAiProvider>
  );
}

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  if (isIssueboardDevAuthBypassEnabled()) return { props: {} };
  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) return { redirect: { destination: '/admin/login', permanent: false } };
    return { props: {} };
  } catch {
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};
