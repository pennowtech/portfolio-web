import React, { useState } from 'react';
import { LuCpu } from 'react-icons/lu';
import { useActiveAiModel } from '@components/admin/AIModelBadge';
import { ProviderSwitcher } from '@components/admin/books/ai/BookAiPanel';
import SettingsModal from '@components/admin/SettingsModal';
import { ProviderMark } from '@components/admin/aiProviderMark';
import { loadAiConfig, saveAiConfig } from '@utils/admin/aiConfigStore';
import { loadTranslationSettings, saveTranslationSettings } from '@utils/books/reader/useAnnotations';

import { ReaderSheet } from './ReaderControls';
import s from './Reader.module.css';

function GoogleTranslateConfig() {
  const [settings, setSettings] = useState(() => loadTranslationSettings());
  const update = (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveTranslationSettings(next);
  };
  return (
    <div className='mt-3 space-y-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-700'>
      <div className='font-bold text-slate-700 dark:text-slate-200'>Reader translation engine</div>
      <div className='flex gap-1.5'>
        <button
          type='button'
          onClick={() => update({ engine: 'ai' })}
          className={`flex-1 rounded-lg border px-2 py-1 font-semibold ${
            settings.engine === 'ai'
              ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
          }`}
        >
          AI provider
        </button>
        <button
          type='button'
          onClick={() => update({ engine: 'google' })}
          className={`flex-1 rounded-lg border px-2 py-1 font-semibold ${
            settings.engine === 'google'
              ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
          }`}
        >
          Google Translate
        </button>
      </div>
      {settings.engine === 'google' && (
        <input
          type='password'
          autoComplete='off'
          value={settings.googleApiKey}
          onChange={(e) => update({ googleApiKey: e.target.value })}
          placeholder='Google Translate API key (optional if set on server)'
          aria-label='Google Translate API key'
          className='w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
        />
      )}
    </div>
  );
}

export function ReaderProviderMenu(props) {
  return (
    <ReaderSheet title='AI provider' onClose={props.onClose}>
      <div className={s.providerMenu}>
        <ProviderSwitcher {...props} />
        <GoogleTranslateConfig />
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
        />
      )}
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
