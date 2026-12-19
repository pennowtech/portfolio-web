import React, { useEffect, useState } from 'react';
import { LuCpu } from 'react-icons/lu';
import {
  AI_CONFIG_CHANGED_EVENT,
  DEFAULT_AI_CONFIG,
  getActiveProviderInstance,
  shortProviderName,
  shortModelLabel,
  loadAiConfig
} from '@utils/admin/aiConfigStore';

const describe = (config) => {
  const instance = getActiveProviderInstance(config);
  if (!instance) return { id: '', provider: '', kind: '', name: '', model: '', shortModel: '', builtin: true };
  return {
    id: instance.id,
    provider: instance.kind,
    kind: instance.kind,
    // The instance's own (possibly renamed) display name -- not a generic
    // kind label, so renaming "Ollama" to "Magnitude" in Settings actually
    // shows "Magnitude" here too.
    name: shortProviderName(instance),
    model: instance.model || '',
    shortModel: shortModelLabel(instance.model),
    builtin: false
  };
};

// The provider and model AI requests will use right now. Reads on mount (modals re-mount each time they open)
// and refreshes when AI settings are saved, from this tab or another.
export const useActiveAiModel = () => {
  const [info, setInfo] = useState(() => describe(DEFAULT_AI_CONFIG));
  useEffect(() => {
    const refresh = () => setInfo(describe(loadAiConfig()));
    refresh();
    window.addEventListener(AI_CONFIG_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(AI_CONFIG_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return info;
};

export default function AIModelBadge({ className = '' }) {
  const { name, shortModel, builtin } = useActiveAiModel();
  const text = builtin ? 'No AI provider selected' : `${name}${shortModel ? ` · ${shortModel}` : ''}`;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-tight ${
        builtin
          ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
          : 'border-emerald-500/30 bg-emerald-50/60 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
      } ${className}`}
      title={builtin ? 'Choose a provider in AI settings' : `Using ${text}`}
      data-ai-model-badge
    >
      <LuCpu className='size-3 shrink-0' aria-hidden='true' />
      <span className='truncate'>
        <span className='sr-only'>AI model in use: </span>
        {text}
      </span>
    </span>
  );
}
