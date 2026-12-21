import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import AdminLayout from '@components/admin/AdminLayout';
import { authOptions, isAdminSession } from '@utils/authOptions';
import { isIssueboardDevAuthBypassEnabled, issueboardDevIdentity } from '@utils/issueboardAuth';
import { getServerSession } from 'next-auth/next';
import {
  FiArrowLeft,
  FiBookOpen,
  FiCheck,
  FiFileText,
  FiGlobe,
  FiImage,
  FiSend,
  FiSettings,
  FiTrash2,
  FiUploadCloud
} from 'react-icons/fi';
import { fetchBooks } from '@utils/books/bookApi';
import { compressImageToDataUrl, extractEpubText, extractPdfText } from '@utils/books/studyExtractors';
import { BookAiProvider } from '@components/admin/books/ai/BookAiContext';
import BookAiPanel from '@components/admin/books/ai/BookAiPanel';
import { openPanelForBook, sendMessage, usePanelState } from '@components/admin/books/ai/chatStore';
import SaveToBookModal from '@components/admin/books/study/SaveToBookModal';
import SettingsModal from '@components/admin/SettingsModal';
import {
  loadAiConfig,
  saveAiConfig,
  getActiveProviderInstance,
  AI_CONFIG_CHANGED_EVENT
} from '@utils/admin/aiConfigStore';
import { supportsVision } from '@utils/admin/visionSupport';

export default function StudyStudioPage({ adminEmail }) {
  const router = useRouter();
  const [studyBooks, setStudyBooks] = useState([]);
  const [targetBookId, setTargetBookId] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [pdfStartPage, setPdfStartPage] = useState(1);
  const [pdfEndPage, setPdfEndPage] = useState(10);
  const [urlInput, setUrlInput] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');

  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveDraftContent, setSaveDraftContent] = useState('');
  const [saveToast, setSaveToast] = useState('');

  const [aiConfig, setAiConfig] = useState(() => loadAiConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const fileInputRef = useRef(null);
  const nextIdRef = useRef(1);
  const genId = (prefix) => `${prefix}-${nextIdRef.current++}`;

  useEffect(() => {
    const refreshConfig = () => setAiConfig(loadAiConfig());
    window.addEventListener(AI_CONFIG_CHANGED_EVENT, refreshConfig);
    return () => window.removeEventListener(AI_CONFIG_CHANGED_EVENT, refreshConfig);
  }, []);

  const loadStudyBooks = async () => {
    try {
      const all = await fetchBooks();
      const mine = all.filter((b) => b.bookKind === 'study_book');
      setStudyBooks(mine);
      if (router.query.bookId) {
        setTargetBookId(String(router.query.bookId));
      } else if (mine.length > 0 && !targetBookId) {
        setTargetBookId(mine[0].id);
      }
    } catch {
      // handled cleanly by empty list
    }
  };

  useEffect(() => {
    loadStudyBooks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.bookId]);

  const activeProvider = getActiveProviderInstance(aiConfig);
  const activeAttachments = attachments.filter((a) => a.enabled);
  const activeTokensEst = activeAttachments.reduce(
    (sum, a) => sum + (a.type === 'image' ? 1100 : Math.ceil((a.text?.length || 0) / 4)),
    0
  );

  const handleFilesSelected = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setExtracting(true);
    setExtractError('');
    try {
      const added = [];
      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.pdf')) {
          const { text, rangeLabel } = await extractPdfText(file, {
            startPage: Number(pdfStartPage) || 1,
            endPage: Number(pdfEndPage) || 10
          });
          added.push({
            id: genId('pdf'),
            type: 'pdf',
            name: file.name,
            label: `${file.name} (${rangeLabel})`,
            text,
            enabled: true
          });
        } else if (lower.endsWith('.epub')) {
          const { text, rangeLabel } = await extractEpubText(file);
          added.push({
            id: genId('epub'),
            type: 'epub',
            name: file.name,
            label: `${file.name} (${rangeLabel})`,
            text,
            enabled: true
          });
        } else if (file.type.startsWith('image/')) {
          const imageDataUrl = await compressImageToDataUrl(file);
          added.push({
            id: genId('img'),
            type: 'image',
            name: file.name,
            label: file.name,
            imageDataUrl,
            enabled: true
          });
        } else if (lower.endsWith('.md') || lower.endsWith('.txt')) {
          const text = (await file.text()).slice(0, 50000);
          added.push({
            id: genId('note'),
            type: 'note',
            name: file.name,
            label: file.name,
            text,
            enabled: true
          });
        } else {
          setExtractError(`Unsupported file "${file.name}". Please upload PDF, EPUB, Image, Markdown, or TXT.`);
        }
      }
      if (added.length) setAttachments((curr) => [...curr, ...added]);
    } catch (err) {
      setExtractError(err.message || 'Could not process the uploaded file.');
    } finally {
      setExtracting(false);
    }
  };

  const handleAddWebpageUrl = async (e) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw || fetchingUrl) return;
    setFetchingUrl(true);
    setExtractError('');
    try {
      const res = await fetch('/api/admin/books/study/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.message || 'Could not fetch webpage.');
      setAttachments((curr) => [
        ...curr,
        {
          id: genId('url'),
          type: 'url',
          name: data.title || data.url,
          label: `${data.title} (${new URL(data.url).hostname})`,
          text: `URL: ${data.url}\n\n${data.text}`,
          enabled: true
        }
      ]);
      setUrlInput('');
    } catch (err) {
      setExtractError(err.message || 'Could not fetch webpage.');
    } finally {
      setFetchingUrl(false);
    }
  };

  const targetBook = studyBooks.find((b) => b.id === targetBookId);
  const { activeChatId } = usePanelState();

  // Feeds the checked Reference Sources into the one embedded AI Assistant
  // chat box below (same chat, same chatStore, same feature set as the
  // docked panel everywhere else) rather than a separate composer of its
  // own -- that duplication is exactly what made Study Studio feel like
  // "a new box" before. An optional typed question rides along with them.
  const handleSendSources = async (e) => {
    e.preventDefault();
    const prompt = question.trim();
    if (sending || (!prompt && activeAttachments.length === 0)) return;
    setChatError('');
    setQuestion('');
    setSending(true);
    try {
      const chatId =
        activeChatId ||
        openPanelForBook({
          bookId: targetBookId || null,
          title: targetBook ? `Study: ${targetBook.title}` : 'Study session'
        });
      const images = activeAttachments.filter((a) => a.type === 'image' && a.imageDataUrl).map((a) => a.imageDataUrl);
      const textFiles = activeAttachments
        .filter((a) => a.type !== 'image' && a.text)
        .map((a) => ({ name: a.label || a.name, text: a.text }));
      await sendMessage(chatId, { text: prompt || 'Please review the attached reference sources.', images, textFiles });
    } catch (err) {
      setChatError(err.message || 'Could not reach the AI chat.');
    } finally {
      setSending(false);
    }
  };

  const hasImageActive = activeAttachments.some((a) => a.type === 'image');
  const visionWarning = hasImageActive && activeProvider && !supportsVision(activeProvider.kind, activeProvider.model);

  return (
    <BookAiProvider
      focusedBook={targetBook || null}
      onSaveMessage={(content) => {
        setSaveDraftContent(content);
        setSaveModalOpen(true);
      }}
    >
      <AdminLayout
        adminEmail={adminEmail}
        title='AI Study Studio | SinghBuildsTech Admin'
        activeNav='books'
        hideBookAiPanel
      >
        <div className='mx-auto max-w-7xl p-4 sm:p-8 space-y-5'>
          <div className='flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800'>
            <div className='flex items-center gap-3'>
              <Link
                href='/admin/books'
                className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              >
                <FiArrowLeft className='size-3.5' /> Library
              </Link>
              <div>
                <h1 className='text-lg sm:text-xl font-bold text-slate-900 dark:text-white'>AI Study Studio</h1>
                <p className='text-xs text-slate-500 dark:text-slate-400'>
                  Ask any general question, reference a webpage URL, or upload PDFs, EPUBs, and pictures to author
                  chapters in your Study Books.
                </p>
              </div>
            </div>

            <div className='flex flex-wrap items-center gap-2'>
              <select
                aria-label='Target Study Book'
                value={targetBookId}
                onChange={(e) => setTargetBookId(e.target.value)}
                className='min-h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
              >
                <option value=''>New Study Book (choose on save)</option>
                {studyBooks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
              {targetBookId && (
                <>
                  <Link
                    href={`/admin/books/${encodeURIComponent(targetBookId)}`}
                    className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  >
                    <FiBookOpen className='size-3.5' /> Open Book
                  </Link>
                  <Link
                    href={`/admin/books/study-read?bookId=${encodeURIComponent(targetBookId)}`}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  >
                    <FiBookOpen className='size-3.5' /> Read Chapters
                  </Link>
                </>
              )}
              <button
                type='button'
                onClick={() => setSettingsOpen(true)}
                className='inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              >
                <FiSettings className='size-3.5' /> AI Config
              </button>
            </div>
          </div>

          {saveToast && (
            <div
              role='status'
              className='flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
            >
              <span className='flex items-center gap-1.5'>
                <FiCheck className='size-4' /> {saveToast}
              </span>
              {targetBookId && (
                <Link
                  href={`/admin/books/study-read?bookId=${encodeURIComponent(targetBookId)}`}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='underline font-bold'
                >
                  Read chapter →
                </Link>
              )}
            </div>
          )}

          <div className='grid grid-cols-1 lg:grid-cols-12 gap-5'>
            {/* Left Rail: Reference Upload & Context Manager */}
            <aside className='lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70 space-y-4 self-start'>
              <div className='flex items-center justify-between'>
                <h2 className='text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400'>
                  Reference Sources
                </h2>
                <span className='font-mono text-[11px] text-slate-500 dark:text-slate-400'>
                  ~{activeTokensEst.toLocaleString()} tok
                </span>
              </div>

              <div className='grid grid-cols-2 gap-2 text-xs'>
                <label className='text-[11px] text-slate-600 dark:text-slate-400'>
                  PDF From Page
                  <input
                    type='number'
                    min='1'
                    value={pdfStartPage}
                    onChange={(e) => setPdfStartPage(e.target.value)}
                    className='mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950'
                  />
                </label>
                <label className='text-[11px] text-slate-600 dark:text-slate-400'>
                  PDF To Page
                  <input
                    type='number'
                    min='1'
                    value={pdfEndPage}
                    onChange={(e) => setPdfEndPage(e.target.value)}
                    className='mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950'
                  />
                </label>
              </div>

              <button
                type='button'
                disabled={extracting}
                onClick={() => fileInputRef.current?.click()}
                className='flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-emerald-500'
              >
                <FiUploadCloud className='size-4' />
                {extracting ? 'Extracting…' : 'Upload PDF, EPUB, Picture, or MD'}
              </button>
              <input
                ref={fileInputRef}
                type='file'
                multiple
                accept='.pdf,.epub,.md,.txt,image/*'
                className='sr-only'
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />

              <form onSubmit={handleAddWebpageUrl} className='flex gap-1.5'>
                <input
                  type='url'
                  aria-label='Webpage URL to attach'
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder='https://... webpage URL (optional)'
                  className='min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                />
                <button
                  type='submit'
                  disabled={fetchingUrl || !urlInput.trim()}
                  className='inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                >
                  <FiGlobe className='size-3.5' />
                  {fetchingUrl ? 'Fetching…' : 'Add URL'}
                </button>
              </form>

              {extractError && (
                <p role='alert' className='text-xs text-rose-600 dark:text-rose-400'>
                  {extractError}
                </p>
              )}
              {visionWarning && (
                <p role='status' className='text-xs text-amber-700 dark:text-amber-300'>
                  Active model may not support vision. Switch to a vision model (e.g. Gemini or GPT-4o) in AI Config for
                  picture analysis.
                </p>
              )}

              <div className='space-y-2'>
                {attachments.length === 0 ? (
                  <p className='text-xs italic text-slate-500 dark:text-slate-400'>
                    No files attached yet. You can also ask general study questions directly.
                  </p>
                ) : (
                  attachments.map((att) => (
                    <div
                      key={att.id}
                      className='flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60'
                    >
                      <label className='flex items-start gap-2 cursor-pointer min-w-0 flex-1'>
                        <input
                          type='checkbox'
                          checked={att.enabled}
                          onChange={() =>
                            setAttachments((curr) =>
                              curr.map((a) => (a.id === att.id ? { ...a, enabled: !a.enabled } : a))
                            )
                          }
                          className='mt-0.5 accent-emerald-600'
                        />
                        <span className='min-w-0 flex-1'>
                          <span className='flex items-center gap-1 text-xs font-semibold text-slate-800 dark:text-slate-100 truncate'>
                            {att.type === 'image' ? (
                              <FiImage className='size-3.5 shrink-0 text-amber-500' />
                            ) : att.type === 'url' ? (
                              <FiGlobe className='size-3.5 shrink-0 text-emerald-600' />
                            ) : (
                              <FiFileText className='size-3.5 shrink-0 text-emerald-600' />
                            )}
                            <span className='truncate'>{att.label || att.name}</span>
                          </span>
                        </span>
                      </label>
                      <button
                        type='button'
                        aria-label={`Remove ${att.name}`}
                        onClick={() => setAttachments((curr) => curr.filter((a) => a.id !== att.id))}
                        className='text-slate-400 hover:text-rose-600 dark:hover:text-rose-400'
                      >
                        <FiTrash2 className='size-3.5' />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {chatError && (
                <p role='alert' className='text-xs font-medium text-rose-600 dark:text-rose-400'>
                  {chatError}
                </p>
              )}
              <form
                onSubmit={handleSendSources}
                className='space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800'
              >
                <input
                  type='text'
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder='Ask about these sources (optional)...'
                  className='w-full min-h-10 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                />
                <button
                  type='submit'
                  disabled={sending || (!question.trim() && activeAttachments.length === 0)}
                  className='flex w-full min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-50'
                >
                  <FiSend className='size-3.5' />
                  {sending ? 'Sending…' : 'Send to chat'}
                </button>
              </form>
            </aside>

            {/* Main Area: Study Studio's own chat box -- the exact same
              chat/provider/model and tool-calling that the docked panel
              uses elsewhere (components/admin/books/ai/BookAiPanel.jsx),
              just rendered inline here instead of floating, so it never
              duplicates or falls behind that implementation again. */}
            <section id='study-chat' className='lg:col-span-8 flex flex-col'>
              <div className='h-[640px] overflow-hidden rounded-2xl border border-slate-200 shadow-sm dark:border-slate-800'>
                <BookAiPanel embedded />
              </div>
            </section>
          </div>
        </div>

        <SaveToBookModal
          isOpen={saveModalOpen}
          onClose={() => setSaveModalOpen(false)}
          studyBooks={studyBooks}
          defaultBookId={targetBookId}
          initialContent={saveDraftContent}
          sources={activeAttachments}
          onSaved={({ book, chapter }) => {
            setStudyBooks((curr) => (curr.some((b) => b.id === book.id) ? curr : [book, ...curr]));
            setTargetBookId(book.id);
            setSaveToast(`Saved "${chapter.title}" to "${book.title}".`);
          }}
        />

        {settingsOpen && (
          <SettingsModal
            isOpen={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            config={aiConfig}
            onSave={(next) => {
              saveAiConfig(next);
              setAiConfig(next);
            }}
          />
        )}
      </AdminLayout>
    </BookAiProvider>
  );
}

export const getServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');

  if (isIssueboardDevAuthBypassEnabled()) {
    return { props: { adminEmail: issueboardDevIdentity } };
  }

  try {
    const session = await getServerSession(req, res, authOptions);
    if (!isAdminSession(session)) {
      return { redirect: { destination: '/admin/login', permanent: false } };
    }
    return { props: { adminEmail: session?.user?.email || '' } };
  } catch {
    return { redirect: { destination: '/admin/login', permanent: false } };
  }
};
