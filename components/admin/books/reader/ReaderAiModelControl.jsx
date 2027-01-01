import React, { useState } from 'react';
import { LuCpu } from 'react-icons/lu';
import { useActiveAiModel } from '@components/admin/AIModelBadge';
import { ProviderSwitcher } from '@components/admin/books/ai/BookAiPanel';
import SettingsModal from '@components/admin/SettingsModal';
import { ProviderMark } from '@components/admin/aiProviderMark';
import { loadAiConfig, saveAiConfig } from '@utils/admin/aiConfigStore';
import {
  loadTranslationSettings,
  saveTranslationSettings,
  testGoogleTranslateApiKey
} from '@utils/books/reader/useAnnotations';

import { ReaderSheet } from './ReaderControls';
import s from './Reader.module.css';

const STATUS_LABEL = { untested: 'Untested', verified: 'Verified', invalid: 'Invalid' };

// Styled with the reader's own --ink/--wash/--accent/--line tokens (see
// Reader.module.css .translateConfig) instead of Tailwind slate/emerald
// classes, so it matches whichever of the reader's 4 themes is active --
// those hardcoded light/dark-only colors were PORT-186's theming bug.
function GoogleTranslateConfig() {
  const [settings, setSettings] = useState(() => loadTranslationSettings());
  const [testing, setTesting] = useState(false);
  const update = (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveTranslationSettings(next);
  };
  const onKeyChange = (value) => update({ googleApiKey: value, status: 'untested', lastTestedAt: null });
  const testConnection = async () => {
    if (testing || !settings.googleApiKey.trim()) return;
    setTesting(true);
    try {
      await testGoogleTranslateApiKey(settings.googleApiKey);
      update({ status: 'verified', lastTestedAt: new Date().toISOString(), lastTestError: '' });
    } catch (error) {
      update({ status: 'invalid', lastTestedAt: new Date().toISOString(), lastTestError: error.message });
    } finally {
      setTesting(false);
    }
  };
  const statusClass =
    settings.status === 'verified' ? s.statusOk : settings.status === 'invalid' ? s.statusBad : s.statusNeutral;

  return (
    <div className={`${s.translateConfig} mt-3 space-y-2 pt-3 text-xs`}>
      <div className='flex items-center justify-between gap-2 font-bold'>
        <span>Reader translation engine</span>
        {settings.engine === 'google' && <span className={s.inUseBadge}>In use</span>}
      </div>
      <div className='flex gap-1.5'>
        <button
          type='button'
          aria-pressed={settings.engine === 'ai'}
          onClick={() => update({ engine: 'ai' })}
          className={`${s.engineButton} flex-1 rounded-lg border px-2 py-1 font-semibold`}
        >
          AI provider
        </button>
        <button
          type='button'
          aria-pressed={settings.engine === 'google'}
          onClick={() => update({ engine: 'google' })}
          className={`${s.engineButton} flex-1 rounded-lg border px-2 py-1 font-semibold`}
        >
          Google Translate
        </button>
      </div>
      {settings.engine === 'google' && (
        <>
          <input
            type='password'
            autoComplete='off'
            value={settings.googleApiKey}
            onChange={(e) => onKeyChange(e.target.value)}
            placeholder='Google Translate API key (optional if set on server)'
            aria-label='Google Translate API key'
            className={`${s.translateInput} w-full rounded-lg border px-2.5 py-1.5 text-xs`}
          />
          <div className='flex items-center justify-between gap-2'>
            <span className={`${statusClass} rounded-full px-2 py-0.5 text-[11px] font-bold`}>
              {settings.googleApiKey.trim() ? STATUS_LABEL[settings.status] : 'Not set'}
            </span>
            <button
              type='button'
              disabled={testing || !settings.googleApiKey.trim()}
              onClick={testConnection}
              className={`${s.engineButton} rounded-lg border px-2 py-1 font-semibold disabled:opacity-50`}
            >
              {testing ? 'Testing…' : 'Test connection'}
            </button>
          </div>
          {settings.lastTestedAt && (
            <p className={s.translateMuted}>
              {settings.status === 'verified' ? 'Verified' : 'Failed'}{' '}
              {new Date(settings.lastTestedAt).toLocaleString()}
              {settings.status === 'invalid' && settings.lastTestError ? `: ${settings.lastTestError}` : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function ReaderProviderMenu(props) {
  return (
    <ReaderSheet title='AI provider' onClose={props.onClose}>
      <div className={s.providerMenu}>
        <ProviderSwitcher {...props} />
      </div>
    </ReaderSheet>
  );
}

// The reader's own "which AI, which model" control -- same badge-and-
// dropdown as the AI Assistant chat's header, but for the one global
// active provider every reader AI feature (translate/word lookup today,
// and the Ask AI panel's *next* chat) actually uses, since there's no
// single "chat" on a reading page to scope a switch to.
export default function ReaderAiModelControl({ className = '', mobile = false }) {
  const Menu = mobile ? ReaderProviderMenu : ProviderSwitcher;
  const info = useActiveAiModel();
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const text = info.builtin ? 'No AI provider' : `${info.name}${info.shortModel ? ` \u00b7 ${info.shortModel}` : ''}`;

  const pick = (providerId, model) => {
    const config = loadAiConfig();
    const providers = (config.providers || []).map((p) =>
      p.id === providerId ? { ...p, model: model || p.model } : p
    );
    saveAiConfig({ ...config, providers, activeProviderId: providerId });
    setOpen(false);
  };

  return (
    <div className={`relative ${className}`}>
      <button
        type='button'
        aria-haspopup='menu'
        aria-expanded={open}
        aria-label='Switch default AI provider or model'
        onClick={() => setOpen((v) => !v)}
        title='Switch the default AI provider or model for new chats'
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d38b30] ${
          info.builtin
            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
            : 'border-emerald-500/30 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300'
        }`}
      >
        {info.kind ? <ProviderMark instance={{ kind: info.kind }} size={12} /> : <LuCpu className='size-3 shrink-0' />}
        <span className='truncate'>{text}</span>
      </button>
      {open && (
        <Menu
          activeInstanceId={info.id}
          activeModelId={info.model}
          onPick={pick}
          onClose={() => setOpen(false)}
          onOpenSettings={() => {
            setOpen(false);
            setSettingsOpen(true);
          }}
        >
          <GoogleTranslateConfig />
        </Menu>
      )}
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
