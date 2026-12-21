import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FiCheck,
  FiChevronDown,
  FiExternalLink,
  FiEye,
  FiEyeOff,
  FiGithub,
  FiKey,
  FiLogOut,
  FiPlus,
  FiRefreshCw,
  FiServer,
  FiTerminal,
  FiTrash2,
  FiZap
} from 'react-icons/fi';
import { AI_PERSONAS } from '../aiPersonas';
import {
  DEFAULT_AI_CONFIG,
  PROVIDER_KINDS,
  PROVIDER_KIND_IDS,
  blankProviderInstance,
  isProviderReady,
  providerApi,
  providerSignIn,
  shortModelLabel,
  loadAiConfig,
  saveAiConfig,
  rememberCustomModel
} from '@utils/admin/aiConfigStore';
import { ProviderMark, providerDisplayName } from '../aiProviderMark';

const shortName = providerDisplayName;

const statusOf = (instance) => {
  if (instance.status === 'ok') return { label: 'Connected', tone: 'ok' };
  if (instance.status === 'bad') return { label: 'Not working', tone: 'bad' };
  if (isProviderReady(instance)) return { label: 'Not tested', tone: 'warn' };
  return { label: 'Not set up', tone: 'idle' };
};

const Avatar = ProviderMark;

// Module-scope (not "during render") so the deadline check in the device-flow
// poll loop below -- which only ever runs from a setTimeout callback, never
// synchronously during render -- doesn't trip the impure-call lint rule.
const isPastDeadline = (deadline) => Date.now() > deadline;

// GitHub Copilot's device-flow sign-in, ported from the architecture
// project: no API key, just a short code to type at github.com/login/device.
// A successful sign-in also fetches the chat-capable model list right away,
// same as "Test connection" does for every other provider.
const GithubSignIn = ({ instance, onChange }) => {
  const [stage, setStage] = useState('idle'); // idle | starting | waiting | fetching-models
  const [device, setDevice] = useState(null); // {userCode, verificationUri, deviceCode, interval}
  const [error, setError] = useState('');
  const timerRef = useRef(null);
  const deadlineRef = useRef(0);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const fetchModels = async (ghToken, ghHost) => {
    try {
      const response = await fetch('/api/admin/ai-test-connection', {
        method: 'POST',
        mode: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ provider: 'ghcopilot', apiKey: ghToken, connOpts: { ghHost } })
      });
      const result = await response.json();
      return Array.isArray(result.models) ? result.models : [];
    } catch {
      return [];
    }
  };

  const poll = async (deviceCode, intervalMs, ghHost) => {
    if (isPastDeadline(deadlineRef.current)) {
      setStage('idle');
      setError('The sign-in code expired. Try again.');
      return;
    }
    let result;
    try {
      const response = await fetch('/api/admin/ai-github-device-poll', {
        method: 'POST',
        mode: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ ghHost, deviceCode })
      });
      result = await response.json();
    } catch {
      result = { ok: false, status: 'pending' };
    }
    if (result.status === 'done') {
      setStage('fetching-models');
      const models = await fetchModels(result.token, ghHost);
      onChange({
        ...instance,
        ghToken: result.token,
        ghUser: result.user || '',
        models,
        model: instance.model && models.includes(instance.model) ? instance.model : models[0] || instance.model,
        status: 'ok',
        msg: `Signed in${result.user ? ` as ${result.user}` : ''}`,
        validated: true
      });
      setStage('idle');
      setDevice(null);
      return;
    }
    if (result.status === 'error') {
      setStage('idle');
      setDevice(null);
      setError(result.message || 'GitHub sign-in failed.');
      return;
    }
    const nextInterval = result.status === 'slow_down' ? intervalMs + 5000 : intervalMs;
    timerRef.current = setTimeout(() => poll(deviceCode, nextInterval, ghHost), nextInterval);
  };

  const startSignIn = async () => {
    setError('');
    setStage('starting');
    try {
      const response = await fetch('/api/admin/ai-github-device-start', {
        method: 'POST',
        mode: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ ghHost: instance.ghHost })
      });
      const result = await response.json();
      if (!result.ok) {
        setStage('idle');
        setError(result.message || 'Could not start GitHub sign-in.');
        return;
      }
      setDevice({ userCode: result.userCode, verificationUri: result.verificationUri });
      deadlineRef.current = Date.now() + (result.expiresIn || 900) * 1000;
      setStage('waiting');
      window.open(result.verificationUri, '_blank', 'noopener,noreferrer');
      timerRef.current = setTimeout(
        () => poll(result.deviceCode, (result.interval || 5) * 1000, instance.ghHost),
        (result.interval || 5) * 1000
      );
    } catch {
      setStage('idle');
      setError('Could not reach the server to start sign-in.');
    }
  };

  const cancel = () => {
    clearTimeout(timerRef.current);
    setStage('idle');
    setDevice(null);
  };

  const signOut = () => onChange({ ...instance, ghToken: '', ghUser: '', status: '', msg: '', models: [] });

  if (instance.ghToken) {
    return (
      <div className='flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'>
        <span className='inline-flex items-center gap-1.5 font-semibold'>
          <FiGithub className='size-3.5' /> Signed in{instance.ghUser ? ` as ${instance.ghUser}` : ''}
        </span>
        <button
          type='button'
          onClick={signOut}
          className='inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 dark:text-emerald-300'
        >
          <FiLogOut className='size-3.5' /> Sign out
        </button>
      </div>
    );
  }

  return (
    <div className='space-y-2'>
      <div>
        <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>
          GitHub host (Enterprise only)
        </label>
        <input
          type='text'
          value={instance.ghHost || 'github.com'}
          onChange={(e) => onChange({ ...instance, ghHost: e.target.value })}
          placeholder='github.com'
          disabled={stage !== 'idle'}
          className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-purple-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
        />
      </div>
      {stage === 'idle' && (
        <button
          type='button'
          onClick={startSignIn}
          className='inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
        >
          <FiGithub className='size-3.5' /> Sign in with GitHub
        </button>
      )}
      {device && (
        <div className='rounded-lg border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-700 dark:bg-slate-900'>
          <p className='text-[10px] text-slate-500'>A GitHub tab just opened. Enter this code there:</p>
          <p className='my-1 font-mono text-lg font-bold tracking-widest text-slate-900 dark:text-white'>
            {device.userCode}
          </p>
          <div className='flex items-center justify-center gap-3'>
            <a
              href={device.verificationUri}
              target='_blank'
              rel='noreferrer'
              className='inline-flex items-center gap-1 text-[11px] font-semibold text-purple-700 hover:text-purple-900 dark:text-purple-400'
            >
              <FiExternalLink className='size-3' /> Open GitHub again
            </a>
            <button
              type='button'
              onClick={cancel}
              className='text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400'
            >
              Cancel
            </button>
          </div>
          <p className='mt-1.5 text-[10px] text-slate-400'>
            {stage === 'fetching-models'
              ? 'Signed in -- fetching your Copilot models…'
              : 'Waiting for you to approve this on GitHub…'}
          </p>
        </div>
      )}
      {error && <p className='text-[11px] font-semibold text-rose-600 dark:text-rose-400'>{error}</p>}
      <p className='text-[10px] text-slate-400'>
        Uses your GitHub Copilot licence (personal, Business or Enterprise). The sign-in token stays only in this
        browser.
      </p>
    </div>
  );
};

// Claude Code CLI relay: no sign-in flow here at all -- it reuses whatever
// `claude` on this machine is already signed into (shared with the VS
// Code/Cursor/Windsurf extension). This only ever reports status; it can't
// crash this page even if the binary is entirely absent, as on the
// deployed site.
const ClaudeCodeSetup = ({ instance, onChange }) => {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const check = async (bin) => {
    setChecking(true);
    try {
      const response = await fetch('/api/admin/ai-claudecli-status', {
        method: 'POST',
        mode: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ ccBin: bin })
      });
      setResult(await response.json());
    } catch {
      setResult({ ok: false, message: 'Could not reach the server to check Claude Code.' });
    } finally {
      setChecking(false);
    }
  };

  // Checks itself as soon as this card shows, same as the architecture
  // project's own Claude Code card -- no button to press, no path to type,
  // for the common case where the binary is just found automatically.
  useEffect(() => {
    check(instance.ccBin);
    // Mount-only: re-checking on every keystroke in the advanced path field
    // would be wrong anyway -- that field has its own explicit "Recheck".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className='space-y-2'>
      {checking && !result && (
        <p className='inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400'>
          <FiRefreshCw className='size-3.5 animate-spin' /> Looking for Claude Code on this computer…
        </p>
      )}
      {result && (
        <div
          className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
            result.ok && result.loggedIn
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          <span>
            <FiTerminal className='mr-1 inline size-3.5 -translate-y-px' />
            {result.ok && result.loggedIn
              ? `Signed in${result.who ? ` as ${result.who}` : ''} -- ready.`
              : result.message}
          </span>
          <button
            type='button'
            onClick={() => check(instance.ccBin)}
            disabled={checking}
            title='Check again'
            className='shrink-0 font-normal underline decoration-dotted disabled:opacity-50'
          >
            {checking ? 'Checking…' : 'Recheck'}
          </button>
        </div>
      )}
      <button
        type='button'
        onClick={() => setAdvancedOpen((v) => !v)}
        className='text-[10px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
      >
        {advancedOpen ? 'Hide advanced option' : 'Not found? Set the path manually…'}
      </button>
      {advancedOpen && (
        <div>
          <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>Path to claude</label>
          <input
            type='text'
            value={instance.ccBin || ''}
            onChange={(e) => onChange({ ...instance, ccBin: e.target.value })}
            placeholder='Leave blank to auto-detect'
            className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-purple-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
          />
        </div>
      )}
      <p className='text-[10px] text-slate-400'>
        Works only while this app runs on your own computer with Claude Code (or its VS Code/Cursor/Windsurf extension)
        installed and signed in -- not on the deployed site.
      </p>
    </div>
  );
};

const CodexCliSetup = ({ instance, onChange }) => {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const check = async (bin) => {
    setChecking(true);
    try {
      const response = await fetch('/api/admin/ai-codexcli-status', {
        method: 'POST',
        mode: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({ cxBin: bin })
      });
      setResult(await response.json());
    } catch {
      setResult({ ok: false, message: 'Could not reach the server to check Codex.' });
    } finally {
      setChecking(false);
    }
  };

  // Same "just works" pattern as ClaudeCodeSetup: checks itself as soon as
  // this card shows, no button to press for the common case.
  useEffect(() => {
    check(instance.cxBin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className='space-y-2'>
      {checking && !result && (
        <p className='inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400'>
          <FiRefreshCw className='size-3.5 animate-spin' /> Looking for Codex on this computer…
        </p>
      )}
      {result && (
        <div
          className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
            result.ok && result.loggedIn
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          <span>
            <FiTerminal className='mr-1 inline size-3.5 -translate-y-px' />
            {result.ok && result.loggedIn
              ? `Signed in${result.method === 'chatgpt' ? ' with ChatGPT' : ''} -- ready.`
              : result.message}
          </span>
          <button
            type='button'
            onClick={() => check(instance.cxBin)}
            disabled={checking}
            title='Check again'
            className='shrink-0 font-normal underline decoration-dotted disabled:opacity-50'
          >
            {checking ? 'Checking…' : 'Recheck'}
          </button>
        </div>
      )}
      <button
        type='button'
        onClick={() => setAdvancedOpen((v) => !v)}
        className='text-[10px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
      >
        {advancedOpen ? 'Hide advanced option' : 'Not found? Set the path manually…'}
      </button>
      {advancedOpen && (
        <div>
          <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>Path to codex</label>
          <input
            type='text'
            value={instance.cxBin || ''}
            onChange={(e) => onChange({ ...instance, cxBin: e.target.value })}
            placeholder='Leave blank to auto-detect'
            className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-purple-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
          />
        </div>
      )}
      <p className='text-[10px] text-slate-400'>
        Works only while this app runs on your own computer with the Codex app/CLI installed and signed in with your
        ChatGPT account -- not on the deployed site. Also only reachable from a phone if the phone can reach this
        computer over the network (same Wi-Fi, or a tunnel/VPN to it) -- never on the deployed site either way.
      </p>
    </div>
  );
};

// One assistant instance's full detail form: name, endpoint, key, model,
// test-connection, and (for OpenAI-wire-protocol kinds) the corporate and
// network options -- auth mode, custom header, api-version, proxy, extra
// headers, insecure cert, "counts as local". Mirrors the architecture
// project's Assistants settings tab.
const ProviderDetail = ({
  instance,
  isActive,
  onChange,
  onRemove,
  onSetActive,
  customModelHistory,
  onApplyCustomModel
}) => {
  const [showKey, setShowKey] = useState(false);
  const [corpOpen, setCorpOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [customModelInput, setCustomModelInput] = useState('');

  const kind = PROVIDER_KINDS[instance.kind] || PROVIDER_KINDS.custom;
  const api = providerApi(instance);
  const signIn = providerSignIn(instance);
  const ready = isProviderReady(instance);
  const knownModels = instance.models?.length ? instance.models : kind.fallbackModels || [];
  const modelOptions =
    instance.model && !knownModels.includes(instance.model) ? [instance.model, ...knownModels] : knownModels;
  const datalistId = `ai-models-${instance.id}`;

  const applyCustomModel = () => {
    const trimmed = customModelInput.trim();
    if (!trimmed) return;
    onApplyCustomModel(trimmed);
    setCustomModelInput('');
  };

  const handleTest = async () => {
    if (!instance.baseUrl?.trim()) {
      onChange({ ...instance, status: 'bad', msg: 'Enter the base URL first.' });
      return;
    }
    setTesting(true);
    try {
      const response = await fetch('/api/admin/ai-test-connection', {
        method: 'POST',
        mode: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
        body: JSON.stringify({
          provider: instance.kind,
          apiKey: instance.apiKey,
          baseUrl: instance.baseUrl,
          connOpts: {
            auth: instance.auth,
            authHeader: instance.authHeader,
            apiVersion: instance.apiVersion,
            headers: instance.headers,
            proxy: instance.proxy,
            insecure: instance.insecure
          }
        })
      });
      const result = await response.json();
      const models = Array.isArray(result.models) && result.models.length ? result.models : instance.models;
      const nextModel =
        instance.model && models.includes(instance.model) ? instance.model : models[0] || instance.model;
      onChange({
        ...instance,
        status: result.ok ? 'ok' : 'bad',
        msg: result.message || (result.ok ? 'Connected' : 'Connection failed.'),
        validated: Boolean(result.ok),
        models,
        model: nextModel
      });
    } catch {
      onChange({ ...instance, status: 'bad', msg: 'Could not reach the server to run the test.', validated: false });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <Avatar instance={instance} />
          <div>
            <h4 className='text-sm font-bold text-slate-900 dark:text-white'>{shortName(instance)}</h4>
            <p className='text-[10px] text-slate-500'>{kind.blurb}</p>
          </div>
        </div>
      </div>

      <div>
        <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>Name</label>
        <input
          type='text'
          value={instance.name}
          onChange={(e) => onChange({ ...instance, name: e.target.value })}
          className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-purple-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
        />
      </div>

      {signIn === 'github' && <GithubSignIn instance={instance} onChange={onChange} />}
      {signIn === 'claudecode' && <ClaudeCodeSetup instance={instance} onChange={onChange} />}
      {signIn === 'codexcli' && <CodexCliSetup instance={instance} onChange={onChange} />}

      {!signIn && (
        <div>
          <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>
            Base URL / Endpoint
          </label>
          <div className='relative'>
            <input
              type='url'
              value={instance.baseUrl}
              onChange={(e) => onChange({ ...instance, baseUrl: e.target.value, status: '', msg: '' })}
              placeholder={kind.baseUrl || 'https://…'}
              className='w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none transition focus:border-purple-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
            />
            <FiServer className='absolute left-2.5 top-2 size-3.5 text-slate-400' />
          </div>
        </div>
      )}

      {!signIn && (
        <div>
          <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>
            {kind.local ? 'API key / token (optional for a local server)' : 'API key / token'}
          </label>
          <div className='relative'>
            <input
              type={showKey ? 'text' : 'password'}
              value={instance.apiKey}
              onChange={(e) => onChange({ ...instance, apiKey: e.target.value, status: '', msg: '' })}
              placeholder={kind.keyHint || 'Key, if the server needs one'}
              className='w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-8 text-xs text-slate-900 outline-none transition focus:border-purple-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
            />
            <FiKey className='absolute left-2.5 top-2 size-3.5 text-slate-400' />
            <button
              type='button'
              onClick={() => setShowKey((v) => !v)}
              className='absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
            >
              {showKey ? <FiEyeOff className='size-3.5' /> : <FiEye className='size-3.5' />}
            </button>
          </div>
          <p className='mt-1 text-[10px] text-slate-400'>
            Stored only in this browser -- never saved to the shared database.
          </p>
        </div>
      )}

      <div>
        <div className='mb-1 flex items-center justify-between'>
          <label className='text-xs font-semibold text-slate-700 dark:text-slate-200'>Model</label>
          {instance.status === 'ok' && (
            <span className='text-[10px] text-emerald-600 dark:text-emerald-400'>
              {instance.models?.length || 0} fetched
            </span>
          )}
        </div>
        <input
          list={datalistId}
          type='text'
          value={instance.model}
          onChange={(e) => onChange({ ...instance, model: e.target.value })}
          placeholder='Model ID'
          className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-purple-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
        />
        <datalist id={datalistId}>
          {modelOptions.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <div className='mt-2 flex gap-1.5'>
          <input
            type='text'
            value={customModelInput}
            onChange={(e) => setCustomModelInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && applyCustomModel()}
            placeholder='Or type a model ID and remember it'
            className='min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition focus:border-purple-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
          />
          <button
            type='button'
            onClick={applyCustomModel}
            disabled={!customModelInput.trim()}
            className='shrink-0 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40'
          >
            Remember
          </button>
        </div>
        {customModelHistory.length > 0 && (
          <div className='mt-1.5 flex flex-wrap gap-1'>
            {customModelHistory.map((m) => (
              <button
                key={m}
                type='button'
                onClick={() => onApplyCustomModel(m)}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                  instance.model === m
                    ? 'border-purple-500 bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        )}
      </div>

      {!signIn && (
        <div className='flex items-center gap-3'>
          <button
            type='button'
            onClick={handleTest}
            disabled={testing}
            className='inline-flex items-center gap-1.5 text-xs font-medium text-purple-700 hover:text-purple-900 disabled:opacity-50 dark:text-purple-400 dark:hover:text-purple-200'
          >
            {testing ? (
              <>
                <FiRefreshCw className='size-3.5 animate-spin' /> Testing…
              </>
            ) : (
              <>
                <FiZap className='size-3.5' /> Test connection
              </>
            )}
          </button>
          {!testing && instance.msg && (
            <span
              className={`text-[11px] font-semibold ${instance.status === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
            >
              {instance.msg}
            </span>
          )}
        </div>
      )}

      {api === 'openai' && !signIn && (
        <div className='rounded-lg border border-slate-200 dark:border-slate-800'>
          <button
            type='button'
            onClick={() => setCorpOpen((v) => !v)}
            className='flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200'
          >
            Corporate and network options
            <FiChevronDown className={`size-3.5 transition-transform ${corpOpen ? 'rotate-180' : ''}`} />
          </button>
          {corpOpen && (
            <div className='space-y-2.5 border-t border-slate-100 p-3 dark:border-slate-800'>
              <div>
                <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>
                  Authentication
                </label>
                <select
                  value={instance.auth}
                  onChange={(e) => onChange({ ...instance, auth: e.target.value, status: '', msg: '' })}
                  className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                >
                  <option value='bearer'>Bearer token (Authorization header)</option>
                  <option value='api-key'>api-key header (Azure OpenAI)</option>
                  <option value='header'>Custom header</option>
                  <option value='none'>No key needed</option>
                </select>
              </div>
              {instance.auth === 'header' && (
                <div>
                  <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>
                    Header name
                  </label>
                  <input
                    type='text'
                    value={instance.authHeader}
                    onChange={(e) => onChange({ ...instance, authHeader: e.target.value })}
                    placeholder='X-Api-Key'
                    className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                  />
                </div>
              )}
              <div>
                <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>
                  API version (Azure)
                </label>
                <input
                  type='text'
                  value={instance.apiVersion}
                  onChange={(e) => onChange({ ...instance, apiVersion: e.target.value })}
                  placeholder='2024-06-01'
                  className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                />
              </div>
              <div>
                <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>Proxy</label>
                <input
                  type='text'
                  value={instance.proxy}
                  onChange={(e) => onChange({ ...instance, proxy: e.target.value })}
                  placeholder='http://proxy.company.com:8080'
                  className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                />
              </div>
              <div>
                <label className='mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200'>
                  Extra headers
                </label>
                <textarea
                  value={instance.headers}
                  onChange={(e) => onChange({ ...instance, headers: e.target.value })}
                  placeholder={'One per line, Name: value'}
                  rows={2}
                  className='w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                />
              </div>
              <label className='flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200'>
                <input
                  type='checkbox'
                  checked={Boolean(instance.insecure)}
                  onChange={(e) => onChange({ ...instance, insecure: e.target.checked })}
                  className='size-3.5 accent-purple-600'
                />
                Accept certificate without checking
              </label>
              <label className='flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200'>
                <input
                  type='checkbox'
                  checked={Boolean(instance.local)}
                  onChange={(e) => onChange({ ...instance, local: e.target.checked ? true : null })}
                  className='size-3.5 accent-purple-600'
                />
                Counts as local (no key required)
              </label>
            </div>
          )}
        </div>
      )}

      <div className='flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800'>
        <button
          type='button'
          onClick={onRemove}
          className='inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300'
        >
          <FiTrash2 className='size-3.5' /> Remove
        </button>
        <button
          type='button'
          onClick={onSetActive}
          disabled={!ready || isActive}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            isActive
              ? 'cursor-default bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-40'
          }`}
        >
          {isActive ? (
            <>
              <FiCheck className='size-3.5' /> In use for chat
            </>
          ) : (
            'Use for chat'
          )}
        </button>
      </div>
    </div>
  );
};

// The AI provider/persona settings form, shared by the standalone AIConfigModal
// and as one tab of the common SettingsModal. Providers are named instances
// you can add more than one of per kind (list on the left, detail on the
// right) -- same layout as the architecture project's Assistants tab.
export const AiProviderSettingsPanel = ({ onSaved }) => {
  const [config, setConfig] = useState(DEFAULT_AI_CONFIG);
  const [selectedId, setSelectedId] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    const loaded = loadAiConfig();
    setConfig(loaded);
    setSelectedId(loaded.activeProviderId || loaded.providers[0]?.id || '');
  }, []);

  const providers = useMemo(() => config.providers || [], [config.providers]);
  const selected = providers.find((p) => p.id === selectedId) || providers[0] || null;

  const togglePersona = (id) => {
    setConfig((prev) => ({
      ...prev,
      personas: prev.personas.includes(id) ? prev.personas.filter((p) => p !== id) : [...prev.personas, id]
    }));
  };

  const updateInstance = (id, next) => {
    setConfig((prev) => ({ ...prev, providers: prev.providers.map((p) => (p.id === id ? next : p)) }));
  };

  const addInstance = (kind) => {
    const instance = blankProviderInstance(kind);
    setConfig((prev) => ({ ...prev, providers: [...prev.providers, instance] }));
    setSelectedId(instance.id);
    setAddOpen(false);
  };

  const removeInstance = (id) => {
    setConfig((prev) => {
      const providers = prev.providers.filter((p) => p.id !== id);
      return { ...prev, providers, activeProviderId: prev.activeProviderId === id ? '' : prev.activeProviderId };
    });
    if (selectedId === id) setSelectedId(providers.find((p) => p.id !== id)?.id || '');
  };

  const handleApplyCustomModel = (id, modelId) => {
    setConfig((prev) => {
      const withHistory = rememberCustomModel(prev, id, modelId);
      return { ...withHistory, providers: prev.providers.map((p) => (p.id === id ? { ...p, model: modelId } : p)) };
    });
  };

  const handleSave = () => {
    saveAiConfig(config);
    onSaved?.(config);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2000);
  };

  const activeInstance = useMemo(
    () => providers.find((p) => p.id === config.activeProviderId) || null,
    [providers, config.activeProviderId]
  );

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='min-h-0 flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar text-xs'>
        <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100'>
          <span className='font-bold'>Active assistant</span>
          {activeInstance ? (
            <span className='text-right'>
              <strong>{shortName(activeInstance)}</strong>
              <span className='mx-1.5 text-emerald-400'>·</span>
              <span className='text-[10px] text-emerald-800 dark:text-emerald-300'>{activeInstance.model}</span>
            </span>
          ) : (
            <span className='text-[10px] text-emerald-800 dark:text-emerald-300'>None configured yet</span>
          )}
        </div>

        {/* No overflow-hidden here -- it used to clip the rounded corners, but
            it also clipped the "Add an assistant" dropdown below, which needs
            to overflow this box. Each child rounds its own outer corners instead. */}
        <div className='grid grid-cols-1 rounded-xl border border-slate-200 dark:border-slate-800 lg:grid-cols-[230px_minmax(0,1fr)]'>
          <aside className='rounded-t-xl border-b border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/40 lg:rounded-t-none lg:rounded-l-xl lg:border-b-0 lg:border-r'>
            <div className='mb-2 flex items-center justify-between'>
              <h4 className='font-bold text-slate-900 dark:text-white'>Assistants</h4>
            </div>
            <div className='space-y-1'>
              {providers.map((p) => {
                const st = statusOf(p);
                return (
                  <button
                    key={p.id}
                    type='button'
                    onClick={() => setSelectedId(p.id)}
                    aria-pressed={selected?.id === p.id}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition ${
                      selected?.id === p.id
                        ? 'bg-emerald-100 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'text-slate-600 hover:bg-white dark:text-slate-400 dark:hover:bg-slate-900'
                    }`}
                  >
                    <Avatar instance={p} size={22} />
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate font-bold'>{shortName(p)}</span>
                      <span
                        className={`block truncate text-[9px] ${
                          st.tone === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : st.tone === 'bad'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'opacity-70'
                        }`}
                      >
                        {st.label}
                      </span>
                    </span>
                    {config.activeProviderId === p.id && (
                      <span className='shrink-0 rounded-full bg-emerald-700 px-1 py-0.5 text-[7px] font-bold text-white'>
                        In use
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className='relative mt-2'>
              <button
                type='button'
                onClick={() => setAddOpen((v) => !v)}
                className='flex w-full items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:border-purple-400 hover:text-purple-700 dark:border-slate-700 dark:text-slate-400 dark:hover:text-purple-300'
              >
                <FiPlus className='size-3.5' /> Add an assistant
              </button>
              {addOpen && (
                <div className='absolute left-0 right-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900'>
                  {PROVIDER_KIND_IDS.map((kind) => (
                    <button
                      key={kind}
                      type='button'
                      onClick={() => addInstance(kind)}
                      className='flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800'
                    >
                      <span className='text-[11px] font-bold text-slate-800 dark:text-slate-100'>
                        {PROVIDER_KINDS[kind].label}
                      </span>
                      <span className='text-[9px] text-slate-400'>{PROVIDER_KINDS[kind].blurb}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>

          <section className='rounded-b-xl p-3 sm:p-4 lg:rounded-b-none lg:rounded-r-xl'>
            {selected ? (
              <ProviderDetail
                instance={selected}
                isActive={config.activeProviderId === selected.id}
                onChange={(next) => updateInstance(selected.id, next)}
                onRemove={() => removeInstance(selected.id)}
                onSetActive={() => setConfig((prev) => ({ ...prev, activeProviderId: selected.id }))}
                customModelHistory={config.customModelHistory?.[selected.id] || []}
                onApplyCustomModel={(modelId) => handleApplyCustomModel(selected.id, modelId)}
              />
            ) : (
              <p className='text-[11px] text-slate-400'>Add an assistant to get started.</p>
            )}
          </section>
        </div>

        {/* Persona Presets -- shared with the AI Rephrase popover, multi-select */}
        <div>
          <div className='flex items-center justify-between mb-1.5'>
            <label className='block font-semibold text-slate-700 dark:text-slate-200'>Writing Tone Personas</label>
            <span className='text-[10px] text-slate-400'>{config.personas.length} selected</span>
          </div>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-1.5'>
            {AI_PERSONAS.map((persona) => {
              const selected2 = config.personas.includes(persona.id);
              return (
                <button
                  key={persona.id}
                  type='button'
                  onClick={() => togglePersona(persona.id)}
                  aria-pressed={selected2}
                  className={`flex items-start gap-2 rounded-lg border p-2 text-left transition ${
                    selected2
                      ? 'border-purple-500 bg-purple-50/60 text-purple-900 dark:bg-purple-950/40 dark:text-purple-200 dark:border-purple-500/60 shadow-2xs'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300'
                  }`}
                >
                  <span
                    className={`mt-0.5 grid size-3.5 shrink-0 place-items-center rounded border ${
                      selected2
                        ? 'border-purple-500 bg-purple-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {selected2 && <FiCheck className='size-2.5' />}
                  </span>
                  <span className='min-w-0'>
                    <span className='block font-bold'>{persona.label}</span>
                    <span className='block text-[10px] text-slate-400 mt-0.5'>{persona.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className='mt-1.5 text-[10px] text-slate-400'>
            These are the defaults offered when you open AI Rephrase on selected text -- you can adjust the selection
            per-rephrase there too.
          </p>
        </div>

        <div className='grid grid-cols-2 gap-2.5'>
          <div>
            <label className='block font-semibold text-slate-700 dark:text-slate-200 mb-1'>
              Temperature ({config.temperature})
            </label>
            <input
              type='range'
              min='0'
              max='1'
              step='0.05'
              value={config.temperature}
              onChange={(e) => setConfig((p) => ({ ...p, temperature: parseFloat(e.target.value) }))}
              className='w-full accent-purple-600 mt-1 cursor-pointer'
            />
          </div>
        </div>

        {/* Custom System Prompt */}
        <div>
          <label className='block font-semibold text-slate-700 dark:text-slate-200 mb-1'>System Persona Prompt</label>
          <textarea
            value={config.systemPrompt}
            onChange={(e) => setConfig((p) => ({ ...p, systemPrompt: e.target.value }))}
            rows={2}
            className='w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-purple-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950/70 dark:text-white'
          />
        </div>
      </div>

      <div className='flex items-center justify-end border-t border-slate-100 bg-slate-50/60 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40'>
        <button
          type='button'
          onClick={handleSave}
          className='inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-purple-500'
        >
          {savedFlash ? (
            <>
              <FiCheck className='size-3.5' /> Saved
            </>
          ) : (
            'Save Configuration'
          )}
        </button>
      </div>
    </div>
  );
};

export default AiProviderSettingsPanel;
