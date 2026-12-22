/* eslint-disable @next/next/no-img-element -- article previews accept user-provided cover URLs */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTheme } from 'next-themes';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { Decoration, EditorView, keymap, ViewPlugin } from '@codemirror/view';
import {
  FiArrowRight,
  FiArrowLeft,
  FiMoreHorizontal,
  FiEye,
  FiEdit3,
  FiSave,
  FiHelpCircle,
  FiGrid,
  FiBookOpen,
  FiTrello,
  FiClock,
  FiDownload,
  FiFileText,
  FiList,
  FiMaximize2,
  FiMinimize2,
  FiSettings,
  FiX
} from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import MarkdownToolbar from './MarkdownToolbar';
import ArticleInspector from './admin/ArticleInspector';
import StudioDialog from './admin/StudioDialog';
import useArticleDraft from './admin/useArticleDraft';
import { articleSlashCommands } from './admin/articleSlashCommands';
import { articleSlug, articleTags } from '@utils/articleDraft';
import { stripCover } from '@utils/articleHistory';
import { validateArticle } from '@utils/articleValidation';
import {
  applyArticleEdit,
  describeArticleForModel,
  splitArticleBlocks,
  undoArticleEdit
} from '@utils/admin/articleBlocks';
import { BookAiProvider } from './admin/books/ai/BookAiContext';
import { closePanel, openPanelForBook, registerChatBridge, usePanelState } from './admin/books/ai/chatStore';
import styles from './admin/ArticleStudio.module.css';

const CodeMirror = dynamic(() => import('@uiw/react-codemirror'), {
  ssr: false,
  loading: () => <p className={styles.loading}>Preparing your writing surface…</p>
});
const ArticlePreview = dynamic(() => import('./Article'), { ssr: false });
const ArticleLibrary = dynamic(() => import('./ArticleLibrary'));
const ArticleEditorHelp = dynamic(() => import('./ArticleEditorHelp'));
const AIConfigModal = dynamic(() => import('./admin/AIConfigModal'));
const AIRephraseModal = dynamic(() => import('./admin/AIRephraseModal'));
const AIWriteArticleModal = dynamic(() => import('./admin/AIWriteArticleModal'));
const FrostedSelectionBubble = dynamic(() => import('./admin/FrostedSelectionBubble'));
// The same assistant as the bookshelf's, pointed at the open article.
const AssistantPanel = dynamic(() => import('./admin/books/ai/BookAiPanel'), { ssr: false });
const ARTICLE_EDIT_TOOLS = ['insert_blocks', 'replace_block', 'delete_block'];

const codeMark = Decoration.mark({ class: styles.codeText });

function visibleCode(view) {
  const ranges = [];
  const tree = syntaxTree(view.state);
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from,
      to,
      enter(node) {
        if (!['FencedCode', 'CodeBlock', 'InlineCode'].includes(node.name)) return;
        const start = Math.max(node.from, from);
        const end = Math.min(node.to, to);
        if (start < end) ranges.push(codeMark.range(start, end));
        // Keep syntax highlighting inside language-specific fences.
        return false;
      }
    });
  }
  return Decoration.set(ranges);
}

const codeTypography = ViewPlugin.define(
  (view) => ({
    decorations: visibleCode(view),
    update(update) {
      if (update.viewportChanged || update.docChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
        this.decorations = visibleCode(update.view);
      }
    }
  }),
  { decorations: (plugin) => plugin.decorations }
);

const formatShortcut = (marker) => (view) => {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  const wrapped =
    selection.from >= marker.length &&
    view.state.sliceDoc(selection.from - marker.length, selection.from) === marker &&
    view.state.sliceDoc(selection.to, selection.to + marker.length) === marker;
  if (wrapped) {
    view.dispatch({
      changes: [
        { from: selection.from - marker.length, to: selection.from, insert: '' },
        { from: selection.to, to: selection.to + marker.length, insert: '' }
      ],
      selection: { anchor: selection.from - marker.length, head: selection.to - marker.length }
    });
  } else {
    const text = selected || 'text';
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: `${marker}${text}${marker}` },
      selection: { anchor: selection.from + marker.length, head: selection.from + marker.length + text.length }
    });
  }
  return true;
};

function ArticleWorkspace({ articleId, adminEmail, defaultPublicationDate, mobile, focusMode, onFocusModeChange }) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const draft = useArticleDraft({ articleId, adminEmail, defaultPublicationDate, router });
  const { form, setForm, slugEdited, setSlugEdited } = draft;
  const editorRef = useRef(null);
  const titleRef = useRef(null);
  const savingRef = useRef(false);
  const activeRef = useRef(true);
  const createdIdRef = useRef('');
  const [viewMode, setViewMode] = useState(router.query.view === 'preview' ? 'preview' : 'edit');
  const [settingsOpen, setSettingsOpen] = useState(!mobile);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const [proseHelp, setProseHelp] = useState(true);
  const studioRef = useRef(null);
  const bodyRef = useRef(null);
  const position = useRef(null);
  const [invalidTarget, setInvalidTarget] = useState(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiConfigOpen, setAIConfigOpen] = useState(false);
  const [rephraseTarget, setRephraseTarget] = useState(null);
  const [writeOpen, setWriteOpen] = useState(false);
  const [publishAction, setPublishAction] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [taxonomy, setTaxonomy] = useState({ categories: [], tags: [], articles: [] });
  const [taxonomyLoading, setTaxonomyLoading] = useState(true);
  const [taxonomyMessage, setTaxonomyMessage] = useState('');
  const [taxonomyRevision, setTaxonomyRevision] = useState(0);
  const disabled = !draft.ready || Boolean(draft.recovery) || submitting;
  const getEditorView = useCallback(() => editorRef.current, []);

  // --- AI chat: the bookshelf assistant, grounded in this article ---------
  // Each article (or the unsaved new one) keeps its own chats.
  const chatKey = `article:${articleId || 'new'}`;
  const chatArticle = useMemo(() => ({ key: chatKey, title: form.title }), [chatKey, form.title]);
  const { isOpen: chatOpen } = usePanelState();
  const formRef = useRef(form);
  useEffect(() => {
    formRef.current = form;
  }, [form]);
  // The chat runs outside React (chatStore.js), so it reaches the editor
  // through this bridge: the article as it is right now on every send, and
  // the approved edits applied as normal, undoable editor changes.
  useEffect(
    () =>
      registerChatBridge('article', {
        endpoint: '/api/admin/article-ai-chat',
        clientTools: ARTICLE_EDIT_TOOLS,
        getContext: () => {
          const view = editorRef.current;
          const current = formRef.current;
          const markdown = view ? view.state.doc.toString() : current.markdown;
          const blocks = splitArticleBlocks(markdown);
          let selection = '';
          let selectionBlocks = [];
          if (view) {
            const { from, to } = view.state.selection.main;
            if (to > from) {
              selection = view.state.sliceDoc(from, to);
              selectionBlocks = blocks.filter((b) => b.to > from && b.from < to).map((b) => b.id);
            }
          }
          return {
            payload: {
              article: {
                title: current.title || '',
                description: current.description || '',
                listing: describeArticleForModel(blocks),
                selection,
                selectionBlocks
              }
            },
            snapshot: { blocks }
          };
        },
        applyCall: (call, snapshot) => applyArticleEdit(editorRef.current, call, snapshot?.blocks || []),
        undo: (change) => undoArticleEdit(editorRef.current, change)
      }),
    []
  );
  // The panel is shared module state; don't leave it open over another page.
  useEffect(() => () => closePanel(), []);
  const toggleChat = () =>
    chatOpen
      ? closePanel()
      : openPanelForBook({ bookId: chatKey, scope: 'article', title: form.title.trim() || 'Untitled article' });

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  useEffect(() => {
    setSettingsOpen(!mobile);
    setMenuOpen(false);
    if (mobile) setViewMode((mode) => (mode === 'split' ? 'edit' : mode));
  }, [mobile]);

  // On Android the visual viewport shrinks independently of the layout viewport.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!mobile || !viewport) return;
    const studio = studioRef.current;
    const resize = () => {
      if (viewport.scale !== 1) return;
      studio.style.setProperty('--writing-height', viewport.height + 'px');
      const view = editorRef.current;
      if (view?.hasFocus)
        view.dispatch({
          effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'nearest', yMargin: 24 })
        });
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      studio.style.removeProperty('--writing-height');
    };
  }, [mobile]);

  const switchPhoneView = () => {
    const body = bodyRef.current;
    if (viewMode === 'edit') {
      const top = body?.scrollTop || 0;
      position.current = { top, progress: top / Math.max(1, (body?.scrollHeight || 0) - (body?.clientHeight || 0)) };
      setViewMode('preview');
    } else setViewMode('edit');
  };

  useEffect(() => {
    const body = bodyRef.current;
    if (!mobile || !body || !position.current) return;
    const { top, progress } = position.current;
    if (viewMode === 'edit') {
      position.current = null;
      const frame = requestAnimationFrame(() => {
        body.scrollTop = top;
      });
      return () => cancelAnimationFrame(frame);
    }
    // The preview renderer is lazy-loaded and has different line heights.
    const restore = () => {
      body.scrollTop = progress * (body.scrollHeight - body.clientHeight);
    };
    restore();
    const observer = new ResizeObserver(restore);
    observer.observe(body.firstElementChild);
    const stop = () => observer.disconnect();
    body.addEventListener('pointerdown', stop);
    body.addEventListener('wheel', stop);
    return () => {
      stop();
      body.removeEventListener('pointerdown', stop);
      body.removeEventListener('wheel', stop);
    };
  }, [mobile, viewMode]);

  useEffect(() => {
    const controller = new AbortController();
    setTaxonomyLoading(true);
    fetch('/api/admin/articles', { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Could not load your articles.');
        setTaxonomy({ categories: result.categories || [], tags: result.tags || [], articles: result.articles || [] });
        setTaxonomyMessage('');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setTaxonomyMessage(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTaxonomyLoading(false);
      });
    return () => controller.abort();
  }, [taxonomyRevision]);

  useEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    const resize = () => {
      title.style.height = '0px';
      title.style.height = `${title.scrollHeight}px`;
    };
    resize();
    let width = title.parentElement.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = title.parentElement.clientWidth;
      if (nextWidth !== width) {
        width = nextWidth;
        resize();
      }
    });
    observer.observe(title.parentElement);
    return () => observer.disconnect();
  }, [form.title, draft.ready, viewMode]);

  useEffect(() => {
    const escape = (event) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        helpOpen ||
        aiConfigOpen ||
        writeOpen ||
        rephraseTarget
      )
        return;
      document
        .querySelectorAll('[data-article-studio] details[open]')
        .forEach((details) => details.removeAttribute('open'));
      onFocusModeChange(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onFocusModeChange, helpOpen, aiConfigOpen, writeOpen, rephraseTarget]);

  const extensions = useMemo(
    () => [
      markdownLanguage({ codeLanguages: languages }),
      codeTypography,
      articleSlashCommands,
      EditorView.lineWrapping,
      EditorView.updateListener.of(({ state, selectionSet, docChanged }) => {
        if (mobile && (selectionSet || docChanged)) setHasSelection(!state.selection.main.empty);
      }),
      EditorView.contentAttributes.of((view) => {
        const attrs = { 'aria-label': 'Article body', 'aria-describedby': 'article-body-help' };
        if (!mobile || !proseHelp) return attrs;
        // Don't let the phone keyboard rewrite code or capitalize identifiers.
        const cursor = view.state.selection.main.head;
        for (let node = syntaxTree(view.state).resolve(cursor, -1); node; node = node.parent) {
          if (['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock'].includes(node.name)) return attrs;
        }
        return {
          ...attrs,
          spellcheck: 'true',
          autocorrect: 'on',
          autocapitalize: 'sentences',
          writingsuggestions: 'true'
        };
      }),
      keymap.of([
        { key: 'Mod-b', run: formatShortcut('**') },
        { key: 'Mod-i', run: formatShortcut('*') }
      ])
    ],
    [mobile, proseHelp]
  );

  const update = (name, value) => {
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'title' && !slugEdited ? { slug: articleSlug(value) } : {})
    }));
    setErrors((current) => ({
      ...current,
      [name]: undefined,
      ...(name === 'title' && !slugEdited ? { slug: undefined } : {})
    }));
    if (message?.validation) setMessage(null);
  };

  const wordCount = useMemo(() => {
    const text = form.markdown
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/!?(?:\[([^\]]*)\])\([^)]+\)/g, '$1')
      .replace(/[#>*_`~|\-[\]]/g, ' ');
    return text.trim() ? text.trim().split(/\s+/u).length : 0;
  }, [form.markdown]);
  const previewMarkdown = `${form.markdown}${form.coverCredit ? `\n\n---\n\n<small>Cover photo by [${form.coverCredit.photographer}](${form.coverCredit.profileUrl}) on [${form.coverCredit.provider}](${form.coverCredit.providerUrl}).</small>` : ''}`;

  const showErrors = (validationErrors) => {
    position.current = null;
    setErrors(validationErrors);
    setViewMode('edit');
    if (!mobile) onFocusModeChange(false);
    const target = ['title', 'markdown', 'coverUrl', 'description', 'category', 'tags', 'publicationDate', 'slug'].find(
      (name) => validationErrors[name]
    );
    const metadata = target && !['title', 'markdown'].includes(target);
    if (mobile || metadata) setSettingsOpen(Boolean(metadata));
    setInvalidTarget(target);
  };

  useEffect(() => {
    if (!invalidTarget || submitting) return;
    const frame = requestAnimationFrame(() => {
      const field =
        invalidTarget === 'markdown'
          ? editorRef.current?.contentDOM
          : document.getElementById('article-' + invalidTarget);
      const target = field || studioRef.current?.querySelector('[aria-invalid="true"]');
      target?.focus({ preventScroll: true });
      const error = document.getElementById('error-' + invalidTarget);
      (invalidTarget === 'markdown' && mobile ? error : target)?.scrollIntoView({ block: 'center' });
      setInvalidTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [invalidTarget, submitting, mobile]);

  const validate = (published) => {
    const result = validateArticle({ ...form, tags: articleTags(form.tags), published });
    if (Object.keys(result.errors).length) {
      showErrors(result.errors);
      setMessage(
        mobile ? null : { type: 'error', validation: true, text: 'Check the highlighted fields before continuing.' }
      );
      return false;
    }
    setErrors({});
    return true;
  };

  const save = async (published) => {
    if (savingRef.current || disabled || !validate(published)) return;
    savingRef.current = true;
    setSubmitting(true);
    setMessage(null);
    draft.persist();
    const id = articleId || createdIdRef.current;
    try {
      const response = await fetch(id ? `/api/admin/articles?id=${encodeURIComponent(id)}` : '/api/admin/articles', {
        method: id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, tags: articleTags(form.tags), published })
      });
      const result = await response.json();
      if (!activeRef.current) return;
      if (!response.ok) {
        if (result.errors) {
          setPublishAction(null);
          showErrors(result.errors);
        }
        throw new Error(
          response.status === 401
            ? 'Your session expired. Download a backup, then sign in again to save to Notion.'
            : result.message || 'Could not save to Notion. Your edits are still here.'
        );
      }
      if (!result.article?.id)
        throw new Error('Notion did not return an article ID. Please check the article library before trying again.');
      const savedForm = { ...form, slug: result.article.slug || form.slug };
      createdIdRef.current = result.article.id;
      // Version history: best effort, never blocks or fails a save.
      fetch('/api/admin/article-snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          articleKey: result.article.id,
          kind: published ? 'published' : 'notion_saved',
          form: stripCover(savedForm)
        })
      }).catch(() => {});
      draft.markSaved(savedForm, published, savedForm.slug, !id);
      setSlugEdited(true);
      setPublishAction(null);
      setMessage({ type: 'success', text: published ? 'Published to your portfolio.' : 'Draft saved to Notion.' });
      setTaxonomyRevision((value) => value + 1);
      if (!id) {
        try {
          await router.replace({ pathname: '/admin/articles/new', query: { id: result.article.id } }, undefined, {
            shallow: true,
            scroll: false
          });
        } catch {
          draft.markSaved(savedForm, published, savedForm.slug);
        }
      }
    } catch (error) {
      if (activeRef.current) setMessage({ type: 'error', text: error.message });
    } finally {
      savingRef.current = false;
      if (activeRef.current) setSubmitting(false);
    }
  };

  const requestPublish = (published) => {
    if (disabled || !validate(published)) return;
    setMessage(null);
    setPublishAction(published);
  };

  const downloadBackup = () => {
    const blob = new Blob([JSON.stringify({ title: form.title, version: 1, form, slugEdited }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${form.slug || 'article-draft'}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const applyRephrase = (text, placement = 'replace') => {
    const below = placement === 'below';
    if (rephraseTarget.whole) update('markdown', below ? `${form.markdown.trimEnd()}\n\n${text}\n` : text);
    else {
      const view = editorRef.current;
      if (!view || view.state.sliceDoc(rephraseTarget.from, rephraseTarget.to) !== rephraseTarget.text) {
        setMessage({ type: 'error', text: 'That selection changed. Select the text again before applying a rewrite.' });
        return;
      }
      const insert = below ? `\n\n${text}` : text;
      const from = below ? rephraseTarget.to : rephraseTarget.from;
      view.dispatch({
        changes: { from, to: rephraseTarget.to, insert },
        selection: { anchor: from + (below ? 2 : 0), head: from + insert.length }
      });
      view.focus();
    }
  };

  const applyWrittenArticle = (text, placement = 'replace') => {
    update('markdown', placement === 'below' ? `${form.markdown.trimEnd()}\n\n${text}\n` : text);
  };

  const toolbar = (
    <fieldset
      className={mobile ? styles.phoneTools : styles.settingsFields}
      disabled={disabled}
      hidden={viewMode === 'preview' || focusMode}
    >
      <legend className='sr-only'>Writing tools</legend>
      <MarkdownToolbar
        studio
        mobile={mobile}
        selectionAction={
          mobile &&
          hasSelection && (
            <button
              type='button'
              onClick={() => {
                const view = editorRef.current;
                const { from, to } = view.state.selection.main;
                if (from !== to) setRephraseTarget({ text: view.state.sliceDoc(from, to), from, to, whole: false });
              }}
            >
              <LuSparkles />
              Rephrase selection
            </button>
          )
        }
        getEditorView={getEditorView}
        markdown={form.markdown}
        onHelp={() => setHelpOpen(true)}
        showLineNumbers={showLineNumbers}
        onToggleLineNumbers={() => setShowLineNumbers((value) => !value)}
        extraActions={
          <>
            <button type='button' onClick={() => setWriteOpen(true)}>
              <LuSparkles />
              Write article with AI
            </button>
            <button
              type='button'
              disabled={!form.markdown.trim()}
              onClick={() => setRephraseTarget({ text: form.markdown, whole: true })}
            >
              <LuSparkles />
              Rephrase article
            </button>
            <button type='button' onClick={toggleChat}>
              <LuSparkles />
              {chatOpen ? 'Close AI chat' : 'Chat with AI'}
            </button>
            <button type='button' onClick={() => setAIConfigOpen(true)}>
              <FiSettings />
              AI settings
            </button>
            <button type='button' onClick={downloadBackup}>
              <FiDownload />
              Download draft backup
            </button>
          </>
        }
      />
    </fieldset>
  );
  const inspector = (
    <ArticleInspector
      form={form}
      update={update}
      errors={errors}
      setSlugEdited={setSlugEdited}
      taxonomy={taxonomy}
      disabled={disabled}
      published={draft.published}
      onUnpublish={() => {
        setSettingsOpen(false);
        requestPublish(false);
      }}
    />
  );
  const preview = (
    <div className={styles.preview} aria-label='Article preview'>
      {form.coverUpload?.dataUrl || form.coverUrl ? (
        <img className={styles.previewCover} src={form.coverUpload?.dataUrl || form.coverUrl} alt='Article cover' />
      ) : null}
      {form.description && <p className={styles.previewDescription}>{form.description}</p>}
      {mobile && !form.markdown.trim() ? (
        <p className={styles.hint}>Tap Write to add your first paragraph.</p>
      ) : (
        <ArticlePreview mdxSource={previewMarkdown} />
      )}
    </div>
  );

  return (
    <section
      className={`${styles.studio} ${focusMode ? styles.focus : ''} ${chatOpen && !mobile ? styles.withChat : ''}`}
      ref={studioRef}
      data-article-studio
      aria-label='Article Studio'
    >
      {mobile ? (
        <>
          <header className={styles.phoneHeader}>
            <Link href='/admin/articles' aria-label='All articles'>
              <FiArrowLeft />
            </Link>
            <span className={styles.saveStatus} role='status'>
              {submitting ? 'Saving to Notion…' : draft.status}
            </span>
            <button type='button' disabled={!draft.ready} onClick={switchPhoneView}>
              {viewMode === 'edit' ? (
                <>
                  <FiEye />
                  Preview
                </>
              ) : (
                <>
                  <FiEdit3 />
                  Write
                </>
              )}
            </button>
            <button
              type='button'
              aria-label='Article menu'
              aria-haspopup='dialog'
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <FiMoreHorizontal />
            </button>
          </header>
          <StudioDialog open={menuOpen} title='Article menu' onClose={() => setMenuOpen(false)}>
            <div
              className={styles.phoneMenu}
              onClick={(e) => {
                if (e.target.closest('button,a')) setMenuOpen(false);
              }}
            >
              {!draft.published && (
                <button type='button' disabled={disabled} onClick={() => save(false)}>
                  <FiSave />
                  Save draft to Notion
                </button>
              )}
              <button
                className={styles.reviewAction}
                type='button'
                disabled={disabled}
                onClick={() => requestPublish(true)}
              >
                <FiArrowRight />
                {draft.published ? 'Review changes' : 'Review and publish'}
              </button>
              <button type='button' onClick={() => setSettingsOpen(true)}>
                <FiSettings />
                Article settings
              </button>
              <button type='button' onClick={downloadBackup} disabled={disabled}>
                <FiDownload />
                Download draft backup
              </button>
              <label>
                <input type='checkbox' checked={proseHelp} onChange={(e) => setProseHelp(e.target.checked)} />
                Spelling and capitalization
              </label>
              <button type='button' onClick={() => setHelpOpen(true)}>
                <FiHelpCircle />
                Markdown help
              </button>
              <button type='button' disabled={submitting} onClick={() => setLibraryOpen(true)}>
                <FiFileText />
                Open another article
              </button>
              <Link href='/admin/articles'>
                <FiList />
                All articles
              </Link>
              <Link href={{ pathname: '/admin/articles/recovery', query: articleId ? { id: articleId } : {} }}>
                <FiClock />
                Version history
              </Link>
              <details>
                <summary>Admin navigation</summary>
                <Link href='/admin'>
                  <FiGrid />
                  Dashboard
                </Link>
                <Link href='/admin/issues'>
                  <FiTrello />
                  Issue board
                </Link>
                <Link href='/admin/books'>
                  <FiBookOpen />
                  Bookshelf
                </Link>
              </details>
            </div>
          </StudioDialog>
        </>
      ) : (
        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={styles.brandMark}>s</span>
            <span>Article Studio</span>
            {!focusMode && (
              <button
                className={styles.button}
                type='button'
                disabled={submitting}
                onClick={() => setLibraryOpen(true)}
              >
                <FiFileText />
                Articles
              </button>
            )}
            {!focusMode && (
              <Link className={styles.button} href='/admin/articles'>
                <FiList />
                Library
              </Link>
            )}
            {!focusMode && (
              <Link
                className={styles.button}
                href={{
                  pathname: '/admin/articles/recovery',
                  query: articleId ? { id: articleId } : {}
                }}
              >
                <FiClock />
                History
              </Link>
            )}
          </div>
          <div className={styles.headerActions}>
            <span className={styles.saveStatus} role='status'>
              {submitting ? 'Saving to Notion…' : draft.status}
            </span>
            <button
              className={`${styles.button} ${chatOpen ? styles.active : ''}`}
              type='button'
              aria-pressed={chatOpen}
              title='Chat about this article, and let AI write or edit sections and diagrams'
              onClick={toggleChat}
            >
              <LuSparkles />
              AI chat
            </button>
            <button
              className={`${styles.button} ${focusMode ? styles.active : ''}`}
              type='button'
              aria-pressed={focusMode}
              title='Focus mode (Escape to exit)'
              onClick={() => onFocusModeChange(!focusMode)}
            >
              {focusMode ? <FiMinimize2 /> : <FiMaximize2 />}
              {focusMode ? 'Exit focus' : 'Focus'}
            </button>
            <div className={styles.segmented} role='group' aria-label='Editor view'>
              {[
                ['edit', 'Write'],
                ['split', 'Split'],
                ['preview', 'Preview']
              ].map(([mode, label]) => (
                <button
                  type='button'
                  key={mode}
                  className={viewMode === mode ? styles.selected : ''}
                  aria-pressed={viewMode === mode}
                  onClick={() => {
                    setViewMode(mode);
                    if (mode === 'split') setSettingsOpen(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {!focusMode && (
              <button
                className={`${styles.button} ${settingsOpen ? styles.active : ''}`}
                type='button'
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen(!settingsOpen)}
              >
                <FiSettings />
                Settings
              </button>
            )}
            {!draft.published && (
              <button className={styles.button} type='button' disabled={disabled} onClick={() => save(false)}>
                Save draft
              </button>
            )}
            <button className={styles.primary} type='button' disabled={disabled} onClick={() => requestPublish(true)}>
              {draft.published ? 'Publish changes' : 'Publish'}
              <FiArrowRight />
            </button>
          </div>
        </header>
      )}

      {draft.recovery && (
        <div className={styles.notice} role='status'>
          <div>
            <strong>
              {draft.recovery.fromOtherTab ? 'Another tab saved a different draft.' : 'A local draft is available.'}
            </strong>
            <p>Your Notion version has not been changed. Choose which copy to work on.</p>
          </div>
          <div className={styles.row}>
            <button className={styles.button} type='button' onClick={() => draft.resolveRecovery(false)}>
              {draft.recovery.fromOtherTab ? 'Keep this tab' : 'Use Notion version'}
            </button>
            <button className={styles.primary} type='button' onClick={() => draft.resolveRecovery(true)}>
              Recover local draft
            </button>
          </div>
        </div>
      )}
      {draft.storageError && (
        <div className={`${styles.notice} ${styles.errorNotice}`} role='alert'>
          <p>{draft.storageError}</p>
          <div className={styles.row}>
            <button className={styles.button} type='button' onClick={draft.persist}>
              Retry local save
            </button>
            <button className={styles.button} type='button' onClick={downloadBackup}>
              <FiDownload />
              Download backup
            </button>
          </div>
        </div>
      )}
      {message && (
        <div
          className={`${styles.notice} ${message.type === 'error' ? styles.errorNotice : ''}`}
          role={message.type === 'error' ? 'alert' : 'status'}
        >
          <p>{message.text}</p>
          <button
            className={styles.iconButton}
            type='button'
            onClick={() => setMessage(null)}
            aria-label='Dismiss message'
          >
            <FiX />
          </button>
        </div>
      )}

      {!draft.ready ? (
        <div className={styles.loading}>
          {draft.loadError ? (
            <>
              <p role='alert'>{draft.loadError}</p>
              <button type='button' className={styles.button} onClick={draft.retryLoad}>
                Retry loading article
              </button>
            </>
          ) : (
            'Loading your article…'
          )}
        </div>
      ) : (
        <div
          ref={bodyRef}
          className={`${styles.body} ${settingsOpen && !focusMode && !mobile ? styles.withSettings : ''}`}
        >
          <div className={styles.canvas}>
            <div className={`${styles.paper} ${viewMode === 'split' ? styles.splitPaper : ''}`}>
              {!mobile && toolbar}
              <div className={styles.document} id='article-form'>
                <span className={styles.eyebrow}>
                  {viewMode === 'preview'
                    ? 'Reader preview'
                    : draft.published
                      ? draft.dirty
                        ? 'Published · Unpublished edits'
                        : 'Published article'
                      : 'Working draft'}
                </span>
                <label htmlFor='article-title' className='sr-only'>
                  Article title
                </label>
                <textarea
                  ref={titleRef}
                  id='article-title'
                  className={styles.title}
                  value={form.title}
                  onChange={(event) => update('title', event.target.value)}
                  placeholder='Give your idea a title…'
                  rows={1}
                  autoCapitalize={mobile && !proseHelp ? 'off' : undefined}
                  autoCorrect={mobile && !proseHelp ? 'off' : undefined}
                  spellCheck={mobile ? proseHelp : undefined}
                  maxLength={180}
                  disabled={disabled}
                  readOnly={viewMode === 'preview'}
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title ? 'error-title' : undefined}
                />
                {errors.title && (
                  <p role='alert' className={styles.error} id='error-title'>
                    {errors.title}
                  </p>
                )}
                <div className={viewMode === 'split' ? styles.split : ''}>
                  <div className={styles.editor} hidden={viewMode === 'preview'}>
                    {mobile && errors.markdown && (
                      <p id='error-markdown' className={styles.error} role='alert'>
                        {errors.markdown}
                      </p>
                    )}
                    <CodeMirror
                      value={form.markdown}
                      theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
                      extensions={extensions}
                      editable={!disabled}
                      placeholder='Start with the reader’s problem. What do you want them to understand?'
                      basicSetup={{
                        lineNumbers: showLineNumbers,
                        foldGutter: false,
                        highlightActiveLine: false,
                        highlightActiveLineGutter: false,
                        highlightSelectionMatches: false,
                        bracketMatching: true,
                        closeBrackets: true,
                        autocompletion: true
                      }}
                      onCreateEditor={(view) => {
                        editorRef.current = view;
                      }}
                      onChange={(value) => update('markdown', value)}
                    />
                    {!mobile && !disabled && (
                      <FrostedSelectionBubble
                        getEditorView={getEditorView}
                        onAIRephrase={({ text, from, to }) => setRephraseTarget({ text, from, to, whole: false })}
                      />
                    )}
                    {!mobile && errors.markdown && (
                      <p id='error-markdown' className={styles.error}>
                        {errors.markdown}
                      </p>
                    )}
                  </div>
                  {viewMode !== 'edit' && preview}
                </div>
              </div>
              <footer className={styles.footer}>
                <span>
                  {wordCount.toLocaleString()} words · {Math.max(1, Math.ceil(wordCount / 220))} min read
                </span>
                <span>
                  {draft.published
                    ? 'Edits stay on this device until you publish changes'
                    : 'Private until you publish'}
                </span>
              </footer>
            </div>
            <div className={styles.underCanvas}>
              <p id='article-body-help' className={styles.hint}>
                Type / at the start of a line to insert a block.{' '}
                {!mobile && 'Markdown supported · Ctrl/⌘ B for bold · Ctrl/⌘ I for italic'}
              </p>
              {draft.published && draft.liveSlug && (
                <Link className={styles.link} href={`/blog/${draft.liveSlug}`} target='_blank' rel='noreferrer'>
                  View live article ↗
                </Link>
              )}
            </div>
          </div>
          {settingsOpen && !focusMode && !mobile && (
            <aside className={styles.inspector} aria-label='Article settings'>
              <div className={styles.settingsHeading}>
                <h2>Article settings</h2>
                <button
                  className={styles.iconButton}
                  type='button'
                  onClick={() => setSettingsOpen(false)}
                  aria-label='Close article settings'
                >
                  <FiX />
                </button>
              </div>
              {inspector}
            </aside>
          )}
        </div>
      )}

      {mobile && draft.ready && toolbar}
      <StudioDialog
        open={mobile && settingsOpen && !focusMode}
        title='Article settings'
        drawer
        onClose={() => setSettingsOpen(false)}
      >
        {mobile && inspector}
      </StudioDialog>
      <StudioDialog open={libraryOpen} title='Your articles' drawer onClose={() => setLibraryOpen(false)}>
        {libraryOpen && (
          <>
            <ArticleLibrary
              articles={taxonomy.articles}
              loading={taxonomyLoading}
              message={taxonomyMessage}
              activeArticleId={articleId}
            />
            {taxonomyMessage && (
              <button type='button' className={styles.button} onClick={() => setTaxonomyRevision((value) => value + 1)}>
                Retry loading articles
              </button>
            )}
            <p className={styles.hint}>Your edits are backed up on this device when you switch articles.</p>
          </>
        )}
      </StudioDialog>
      <StudioDialog
        open={publishAction !== null}
        title={
          publishAction === false
            ? 'Move this article to draft?'
            : draft.published
              ? 'Publish these changes?'
              : 'Ready for your readers?'
        }
        onClose={() => setPublishAction(null)}
        busy={submitting}
        actions={
          <>
            <button
              className={styles.button}
              type='button'
              disabled={submitting}
              onClick={() => setPublishAction(null)}
            >
              Keep writing
            </button>
            <button className={styles.primary} type='button' disabled={submitting} onClick={() => save(publishAction)}>
              {submitting
                ? 'Saving to Notion…'
                : publishAction === false
                  ? 'Move to draft'
                  : draft.published
                    ? 'Publish changes'
                    : 'Publish article'}
            </button>
          </>
        }
      >
        <p className={styles.reviewTitle}>{form.title}</p>
        <div className={styles.url}>/blog/{form.slug}</div>
        <p>
          {publishAction === false
            ? 'This removes the article from the public portfolio and saves the current content as a Notion draft.'
            : draft.published
              ? 'This replaces the public article with the version you just reviewed.'
              : 'This will make your article available on your public portfolio.'}
        </p>
        <p className={styles.hint}>
          {wordCount.toLocaleString()} words · {form.category} · {form.publicationDate}
        </p>
        {message?.type === 'error' && (
          <p className={styles.error} role='alert'>
            {message.text}
          </p>
        )}
      </StudioDialog>
      {helpOpen && <ArticleEditorHelp open={helpOpen} onClose={() => setHelpOpen(false)} />}
      {aiConfigOpen && <AIConfigModal isOpen={aiConfigOpen} onClose={() => setAIConfigOpen(false)} />}
      {writeOpen && (
        <AIWriteArticleModal
          isOpen
          hasContent={Boolean(form.markdown.trim())}
          title={form.title}
          category={form.category}
          tags={articleTags(form.tags)}
          onApply={applyWrittenArticle}
          onClose={() => setWriteOpen(false)}
        />
      )}
      <BookAiProvider scope='article' article={chatArticle}>
        <AssistantPanel hideLauncher />
      </BookAiProvider>
      {rephraseTarget && (
        <AIRephraseModal
          isOpen
          text={rephraseTarget.text}
          scopeLabel={rephraseTarget.whole ? 'whole article' : 'selected text'}
          onApply={applyRephrase}
          onClose={() => setRephraseTarget(null)}
        />
      )}
    </section>
  );
}

export default function ArticleEditor(props) {
  const router = useRouter();
  if (!router.isReady) return <p className={styles.loading}>Opening Article Studio…</p>;
  const articleId = typeof router.query.id === 'string' ? router.query.id : '';
  // A new document gets its own editor history, backup key, and pending network requests.
  return <ArticleWorkspace key={`${props.adminEmail}:${articleId || 'new'}`} articleId={articleId} {...props} />;
}
