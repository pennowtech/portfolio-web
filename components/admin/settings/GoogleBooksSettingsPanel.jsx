import React, { useState } from 'react';
import { FiExternalLink, FiKey, FiRefreshCw, FiZap } from 'react-icons/fi';
import { Field, HINT_CLASS, LINK_CLASS, SECONDARY_BUTTON, SecretInput, StatusNote } from './settingsUi';

const GOOGLE_BOOKS_API = 'https://www.googleapis.com/books/v1/volumes';
const CONSOLE_URL = 'https://console.cloud.google.com/apis/library/books.googleapis.com';

// One real lookup with the key, the same request AI Autofill makes.
const testGoogleBooksKey = async (key) => {
  try {
    const response = await fetch(
      `${GOOGLE_BOOKS_API}?q=isbn:9780140449136&maxResults=1&key=${encodeURIComponent(key)}`
    );
    if (response.ok) return { tone: 'ok', text: 'The key works. Lookups now use your own quota.' };
    if (response.status === 400 || response.status === 403) {
      return {
        tone: 'bad',
        text: 'Google rejected this key. Check that it is copied in full and that the Books API is enabled for it.'
      };
    }
    if (response.status === 429) {
      return { tone: 'bad', text: 'This key has used up its quota for today. It will work again tomorrow.' };
    }
    return { tone: 'bad', text: `Google answered with an error (${response.status}). Try again in a minute.` };
  } catch {
    return { tone: 'bad', text: 'Could not reach Google. Check your connection and try again.' };
  }
};

// The Google Books lookup key. Controlled by SettingsModal, which owns the
// settings and saves them automatically.
export const GoogleBooksSettingsPanel = ({ settings, update }) => {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);
  const key = settings.googleBooksApiKey || '';
  const trimmed = key.trim();
  const looksOdd = trimmed.length > 0 && !trimmed.startsWith('AIza');

  const runTest = async () => {
    if (!trimmed || testing) return;
    setTesting(true);
    setResult(null);
    setResult(await testGoogleBooksKey(trimmed));
    setTesting(false);
  };

  return (
    <div className='space-y-4'>
      <Field
        label='Google Books API key (optional)'
        hint={
          <>
            AI Autofill and metadata import look books up by title, author or ISBN through Google Books. Without a key,
            every visitor shares a small daily quota. A free key from the{' '}
            <a href={CONSOLE_URL} target='_blank' rel='noreferrer' className={LINK_CLASS}>
              Google Cloud Console
              <FiExternalLink className='ml-1 inline size-3.5 -translate-y-px' aria-label='(opens in a new tab)' />
            </a>{' '}
            raises it a lot. The key stays in this browser and is sent only with lookups.
          </>
        }
      >
        {({ id, describedBy }) => (
          <SecretInput
            id={id}
            describedBy={describedBy}
            value={key}
            onChange={(v) => {
              setResult(null);
              update((p) => ({ ...p, googleBooksApiKey: v }));
            }}
            onEnter={runTest}
            placeholder='AIza…'
            icon={FiKey}
          />
        )}
      </Field>

      {looksOdd && (
        <p className={`${HINT_CLASS} mt-0`}>
          Google API keys usually start with “AIza”. Check that you copied all of it.
        </p>
      )}

      <div className='flex flex-wrap items-center gap-3'>
        <button type='button' onClick={runTest} disabled={!trimmed || testing} className={SECONDARY_BUTTON}>
          {testing ? (
            <FiRefreshCw className='size-4 animate-spin' aria-hidden='true' />
          ) : (
            <FiZap className='size-4' aria-hidden='true' />
          )}
          {testing ? 'Testing…' : 'Test key'}
        </button>
        {!trimmed && <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>Enter a key to test it.</span>}
      </div>

      {result && <StatusNote tone={result.tone}>{result.text}</StatusNote>}
    </div>
  );
};

export default GoogleBooksSettingsPanel;
