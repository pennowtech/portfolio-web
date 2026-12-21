import { useEffect, useRef, useState } from 'react';
import { LuSparkles } from 'react-icons/lu';
import { FiRefreshCw, FiCheck } from 'react-icons/fi';
import { getActiveProviderCreds, loadAiConfig } from '@utils/admin/aiConfigStore';
import { updatePersistedBook } from '@utils/books/bookApi';
import { paintCover } from '@utils/books/coverArt';
import s from './CoverGenerator.module.css';

export default function CoverGenerator({ book, onSaved }) {
  const ref = useRef(null);
  const request = useRef(null);
  const [draft, setDraft] = useState(null);
  const [direction, setDirection] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [model, setModel] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  const close = () => {
    if (status === 'saving') return;
    request.current?.abort();
    request.current = null;
    ref.current.close();
    setDraft(null);
    setStatus('');
    setError('');
    setDirection('');
  };
  async function generate() {
    const { provider, model, baseUrl, apiKey } = getActiveProviderCreds(loadAiConfig());
    if (!provider) return setError('Choose a model in AI Configure before generating a cover.');
    const controller = new AbortController();
    request.current = controller;
    setStatus('drawing');
    setError('');
    try {
      const response = await fetch('/api/admin/books/ai-cover', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({
          provider,
          model,
          baseUrl,
          apiKey,
          title: book.title,
          author: book.author || '',
          genre: String(book.genre || book.shelf || '').slice(0, 300),
          direction,
          previous: draft?.previous || ''
        })
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          typeof result.error === 'string' ? result.error : result.error?.message || 'Couldn’t generate this cover.'
        );
      const design = result.design;
      const image = paintCover(book, design);
      if (image === draft?.image) throw new Error('The model repeated this cover. Try a different art direction.');
      setDraft({ image, previous: design.palette + ' ' + design.motif });
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || 'Couldn’t draw the cover. Please try again.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setStatus('');
      }
    }
  }
  async function accept() {
    setStatus('saving');
    setError('');
    try {
      const updated = await updatePersistedBook(book.id, {
        coverImage: draft.image,
        coverUrl: null,
        coverLocalPath: null
      });
      onSaved(updated);
      close();
    } catch (e) {
      setStatus('');
      setError(e.message || 'Couldn’t save. Try again.');
    }
  }
  return (
    <>
      <button
        className={s.launch}
        type='button'
        onClick={() => {
          setModel(getActiveProviderCreds(loadAiConfig()).model);
          ref.current.showModal();
        }}
      >
        <LuSparkles /> Generate AI cover
      </button>
      <dialog
        ref={ref}
        className={s.studio}
        aria-label='AI book cover'
        onKeyDown={(e) => e.stopPropagation()}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className={s.body}>
          <h2>{draft ? 'Review your cover' : 'Design a cover'}</h2>
          {draft ? (
            <div className={s.preview}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt={'Proposed cover for ' + book.title} src={draft.image} />
            </div>
          ) : (
            <p>
              <strong>{book.title}</strong> · {book.author}
            </p>
          )}
          <label>
            Art direction <span>(optional)</span>
            <input
              maxLength={300}
              value={direction}
              disabled={!!status}
              onChange={(e) => setDirection(e.target.value)}
              placeholder='Moonlit forest in teal'
            />
          </label>
          <p>
            {draft
              ? 'Only Accept replaces the cover.'
              : model
                ? 'The title, author, genre and art direction go to ' + model + '. Provider charges may apply.'
                : 'Choose an active model in AI Configure to generate artwork.'}
          </p>
          {error && <p role='alert'>{error}</p>}
        </div>
        <footer>
          <button type='button' disabled={status === 'saving'} onClick={close}>
            Cancel
          </button>
          {draft && (
            <button type='button' disabled={!!status} onClick={generate}>
              <FiRefreshCw /> Redraw
            </button>
          )}
          <button className={s.primary} type='button' disabled={!!status || !model} onClick={draft ? accept : generate}>
            {status === 'drawing' ? (
              'Drawing…'
            ) : status === 'saving' ? (
              'Saving…'
            ) : draft ? (
              <>
                <FiCheck />
                Accept
              </>
            ) : (
              <>
                <LuSparkles />
                Generate
              </>
            )}
          </button>
        </footer>
      </dialog>
    </>
  );
}
