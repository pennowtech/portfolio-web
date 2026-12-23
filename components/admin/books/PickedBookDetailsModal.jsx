import React, { useEffect, useRef, useState } from 'react';
import { FiImage, FiLoader, FiRefreshCw, FiUpload, FiX } from 'react-icons/fi';
import { LuSparkles } from 'react-icons/lu';
import { getActiveProviderCreds, loadAiConfig } from '@utils/admin/aiConfigStore';
import { paintCover } from '@utils/books/coverArt';
import { coverBlobToDataUrl } from '@utils/books/cloudUploadClient';
import { formatBytes } from '@utils/books/library/scannerModel';

const inputClass =
  'min-h-10 w-full rounded-lg border border-stone-300 bg-white px-2.5 text-sm text-stone-900 placeholder-stone-500 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100';

const Field = ({ label, children, className = '' }) => (
  <label className={`block space-y-1 ${className}`}>
    <span className='text-[11px] font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400'>{label}</span>
    {children}
  </label>
);

const PickedBookDetailsModal = ({ item, collections, onClose, onUpdateEdit, onRefreshLookup }) => {
  const fileInputRef = useRef(null);
  const [coverBusy, setCoverBusy] = useState(''); // 'upload' | 'ai' | 'refresh'
  const [coverError, setCoverError] = useState('');
  const [coverNote, setCoverNote] = useState('');
  const [previousArt, setPreviousArt] = useState('');

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!item) return null;

  const coverSrc = item.edit.coverImage || item.edit.coverUrl || item.preview || '';

  const handleUploadCover = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setCoverError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    setCoverBusy('upload');
    setCoverError('');
    setCoverNote('');
    try {
      const dataUrl = await coverBlobToDataUrl(file);
      onUpdateEdit({ coverImage: dataUrl, coverUrl: '' });
      setCoverNote('Custom cover uploaded.');
    } catch (error) {
      setCoverError(error.message || 'Could not process image.');
    } finally {
      setCoverBusy('');
    }
  };

  const handleGenerateAiCover = async () => {
    const { provider, model, baseUrl, apiKey } = getActiveProviderCreds(loadAiConfig());
    if (!provider) {
      setCoverError('Configure an AI model in AI Settings before generating a cover.');
      return;
    }
    const title = (item.edit.title || item.name || '').trim();
    if (!title) {
      setCoverError('Add a title before generating a cover.');
      return;
    }
    setCoverBusy('ai');
    setCoverError('');
    setCoverNote('');
    try {
      const response = await fetch('/api/admin/books/ai-cover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({
          provider,
          model,
          baseUrl,
          apiKey,
          title,
          author: item.edit.author || '',
          genre: String(item.edit.genre || '').slice(0, 300),
          direction: '',
          previous: previousArt
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof result.error === 'string' ? result.error : result.error?.message || 'Could not generate cover.'
        );
      }
      const image = paintCover({ title, author: item.edit.author || '' }, result.design);
      setPreviousArt(`${result.design.palette} ${result.design.motif}`);
      onUpdateEdit({ coverImage: image, coverUrl: '' });
      setCoverNote('AI cover generated.');
    } catch (error) {
      setCoverError(error.message || 'Could not generate cover.');
    } finally {
      setCoverBusy('');
    }
  };

  const handleRefreshCover = async () => {
    if (!onRefreshLookup) return;
    setCoverBusy('refresh');
    setCoverError('');
    setCoverNote('');
    try {
      await onRefreshLookup(item);
      setCoverNote('Refreshed book details & cover from online lookup.');
    } catch (error) {
      setCoverError(error.message || 'Online lookup failed.');
    } finally {
      setCoverBusy('');
    }
  };

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm'
      role='dialog'
      aria-modal='true'
      aria-labelledby='picked-book-modal-title'
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className='flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-stone-950'>
        <div className='flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800'>
          <div className='min-w-0'>
            <h2 id='picked-book-modal-title' className='truncate text-lg font-bold text-stone-900 dark:text-white'>
              {item.edit.title || item.name}
            </h2>
            <p className='truncate text-xs text-stone-500 dark:text-stone-400'>
              {item.ext?.toUpperCase()} · {formatBytes(item.size)} · {item.relativePath}
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            aria-label='Close details popup'
            className='grid size-9 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-white'
          >
            <FiX className='size-5' />
          </button>
        </div>

        <div className='flex-1 space-y-5 overflow-y-auto p-5'>
          {/* Cover preview + Refresh / Upload / AI Generate */}
          <div className='flex flex-col gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-800 dark:bg-stone-900/50 sm:flex-row sm:items-center'>
            <div className='h-36 w-24 shrink-0 overflow-hidden rounded-lg bg-stone-200 shadow-sm dark:bg-stone-800'>
              {coverSrc ? (
                // eslint-disable-next-line @next/next/no-img-element -- local blob, data URL, or remote cover preview
                <img src={coverSrc} alt='' className='h-full w-full object-cover' />
              ) : (
                <div className='flex h-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-amber-800 to-stone-950 p-2 text-center text-white'>
                  <FiImage className='size-5 opacity-70' aria-hidden='true' />
                  <span className='line-clamp-3 text-[10px] font-bold'>{item.edit.title || item.name}</span>
                </div>
              )}
            </div>
            <div className='min-w-0 flex-1 space-y-2.5'>
              <div className='text-xs font-bold uppercase tracking-wide text-stone-600 dark:text-stone-300'>
                Cover Image
              </div>
              <div className='flex flex-wrap gap-2'>
                <button
                  type='button'
                  onClick={handleRefreshCover}
                  disabled={Boolean(coverBusy)}
                  className='inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800'
                >
                  {coverBusy === 'refresh' ? (
                    <FiLoader className='size-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <FiRefreshCw className='size-3.5' aria-hidden='true' />
                  )}
                  Refresh online
                </button>
                <button
                  type='button'
                  onClick={() => fileInputRef.current?.click()}
                  disabled={Boolean(coverBusy)}
                  className='inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800'
                >
                  {coverBusy === 'upload' ? (
                    <FiLoader className='size-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <FiUpload className='size-3.5' aria-hidden='true' />
                  )}
                  Upload cover
                </button>
                <button
                  type='button'
                  onClick={handleGenerateAiCover}
                  disabled={Boolean(coverBusy)}
                  className='inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50'
                >
                  {coverBusy === 'ai' ? (
                    <FiLoader className='size-3.5 animate-spin' aria-hidden='true' />
                  ) : (
                    <LuSparkles className='size-3.5' aria-hidden='true' />
                  )}
                  AI generate
                </button>
                <input
                  ref={fileInputRef}
                  type='file'
                  accept='image/jpeg,image/png,image/webp'
                  onChange={handleUploadCover}
                  className='sr-only'
                  tabIndex={-1}
                />
              </div>
              {coverError && (
                <p role='alert' className='text-xs font-medium text-rose-700 dark:text-rose-400'>
                  {coverError}
                </p>
              )}
              {coverNote && (
                <p role='status' className='text-xs font-medium text-emerald-700 dark:text-emerald-400'>
                  {coverNote}
                </p>
              )}
            </div>
          </div>

          {/* Editable details */}
          <div className='grid grid-cols-2 gap-3'>
            <Field label='Title' className='col-span-2'>
              <input
                className={inputClass}
                value={item.edit.title || ''}
                onChange={(e) => onUpdateEdit({ title: e.target.value })}
              />
            </Field>
            <Field label='Author' className='col-span-2 sm:col-span-1'>
              <input
                className={inputClass}
                value={item.edit.author || ''}
                onChange={(e) => onUpdateEdit({ author: e.target.value })}
              />
            </Field>
            <Field label='Collection' className='col-span-2 sm:col-span-1'>
              <select
                className={inputClass}
                value={item.edit.shelfOverride || ''}
                onChange={(e) => onUpdateEdit({ shelfOverride: e.target.value })}
              >
                <option value=''>Use batch collection</option>
                {collections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label='Genre' className='col-span-2 sm:col-span-1'>
              <input
                className={inputClass}
                value={item.edit.genre || ''}
                onChange={(e) => onUpdateEdit({ genre: e.target.value })}
              />
            </Field>
            <Field label='Publisher' className='col-span-2 sm:col-span-1'>
              <input
                className={inputClass}
                value={item.edit.publisher || ''}
                onChange={(e) => onUpdateEdit({ publisher: e.target.value })}
              />
            </Field>
            <Field label='Year'>
              <input
                className={inputClass}
                inputMode='numeric'
                value={item.edit.publishedYear || ''}
                onChange={(e) => onUpdateEdit({ publishedYear: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              />
            </Field>
            <Field label='Pages'>
              <input
                className={inputClass}
                inputMode='numeric'
                value={item.edit.totalPages || ''}
                onChange={(e) => onUpdateEdit({ totalPages: e.target.value.replace(/\D/g, '').slice(0, 6) })}
              />
            </Field>
            <Field label='ISBN'>
              <input
                className={inputClass}
                value={item.edit.isbn || ''}
                onChange={(e) => onUpdateEdit({ isbn: e.target.value })}
              />
            </Field>
            <Field label='Language'>
              <input
                className={inputClass}
                value={item.edit.language || ''}
                onChange={(e) => onUpdateEdit({ language: e.target.value })}
              />
            </Field>
            <Field label='Rating (0–5)'>
              <input
                className={inputClass}
                inputMode='decimal'
                value={item.edit.rating ?? ''}
                onChange={(e) => onUpdateEdit({ rating: e.target.value.replace(/[^\d.]/g, '').slice(0, 3) })}
                onBlur={(e) => {
                  const n = Number(e.target.value);
                  onUpdateEdit({
                    rating: e.target.value === '' || !Number.isFinite(n) ? '' : Math.min(5, Math.max(0, n))
                  });
                }}
              />
            </Field>
            <Field label='Cover image URL'>
              <input
                className={inputClass}
                value={item.edit.coverUrl || ''}
                onChange={(e) => onUpdateEdit({ coverUrl: e.target.value, coverImage: '' })}
                placeholder='Filled by online lookup, or paste a URL'
              />
            </Field>
            <Field label='Description' className='col-span-2'>
              <textarea
                rows={4}
                className={`${inputClass} min-h-0 py-2`}
                value={item.edit.description || ''}
                onChange={(e) => onUpdateEdit({ description: e.target.value })}
              />
            </Field>
          </div>
        </div>

        <div className='flex items-center justify-end gap-2 border-t border-stone-200 px-5 py-3 dark:border-stone-800'>
          <button
            type='button'
            onClick={onClose}
            className='inline-flex min-h-10 items-center rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white hover:bg-emerald-700'
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default PickedBookDetailsModal;
