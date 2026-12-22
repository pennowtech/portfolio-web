import React, { useEffect, useId, useRef, useState } from 'react';
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiCheck,
  FiChevronDown,
  FiCopy,
  FiExternalLink,
  FiGithub,
  FiKey,
  FiLogOut,
  FiPlus,
  FiRefreshCw,
  FiServer,
  FiTrash2,
  FiX,
  FiZap
} from 'react-icons/fi';
import {
  PROVIDER_KINDS,
  PROVIDER_KIND_IDS,
  blankProviderInstance,
  getActiveProviderInstance,
  isProviderReady,
  providerApi,
  providerSignIn,
  rememberCustomModel
} from '@utils/admin/aiConfigStore';
import { ProviderMark, providerDisplayName } from '../aiProviderMark';
import {
  DANGER_QUIET_BUTTON,
  FOCUS_RING,
  Field,
  HINT_CLASS,
  INPUT_CLASS,
  LABEL_CLASS,
  LINK_CLASS,
  PRIMARY_BUTTON,
  QUIET_BUTTON,
  SECONDARY_BUTTON,
  SUBHEADING_CLASS,
  SecretInput,
  StatusNote
} from './settingsUi';

const shortName = providerDisplayName;

const statusOf = (instance) => {
  if (instance.status === 'ok') return { label: 'Connected', tone: 'ok' };
  if (instance.status === 'bad') return { label: 'Not working', tone: 'bad' };
  if (isProviderReady(instance)) return { label: 'Not tested', tone: 'idle' };
  return { label: 'Not set up', tone: 'idle' };
};

const STATUS_TEXT = {
  ok: 'text-[#145b43] dark:text-[#88dbb6]',
  bad: 'text-[#a3361f] dark:text-[#f2a58e]',
  idle: 'text-[#635648] dark:text-[#c9bbaa]'
};

const IN_USE_TAG =
  'inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e8efe7] px-2 py-0.5 text-xs font-semibold text-[#145b43] dark:bg-[#26332b] dark:text-[#88dbb6]';

// Module scope (not during render) so the device-flow poll loop, which only
// runs from timers, doesn't trip the impure-call lint rule.
const isPastDeadline = (deadline) => Date.now() > deadline;
const msLeft = (deadline) => Math.max(0, deadline - Date.now());
const formatCountdown = (ms) => {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const postJson = async (url, body) => {
  const response = await fetch(url, {
    method: 'POST',
    mode: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Origin': window.location.origin },
    body: JSON.stringify(body)
  });
  return response.json();
};

// Provider error text is often a raw HTTP dump. Map the common cases to a
// sentence that names the problem and the fix; the raw text stays available.
const friendlyError = (raw = '') => {
  const m = String(raw).toLowerCase();
  if (/\b401\b|unauthori[sz]ed|incorrect api key|invalid[^.]*key|authentication/.test(m)) {
    return 'That key was rejected. Check that it is copied in full, or create a new one.';
  }
  if (/\b403\b|forbidden|permission/.test(m))
    return 'The key works, but it is not allowed to use this service or model.';
  if (/\b404\b|not found/.test(m)) return 'Nothing answered at that address. Check the server address.';
  if (/\b429\b|rate.?limit|quota/.test(m)) {
    return 'The provider is limiting this key right now. Wait a minute, or check your plan’s quota.';
  }
  if (/certificate|self.signed|\bssl\b|\btls\b/.test(m)) {
    return 'The server’s certificate could not be checked. Corporate and network options has a setting for this.';
  }
  if (/enotfound|econnrefused|fetch failed|network|timed? ?out|etimedout|getaddrinfo/.test(m)) {
    return 'Could not reach that address. Check the server address and your network.';
  }
  return '';
};

// What still stands between this assistant and "Use for chat".
const missingRequirement = (instance) => {
  const signIn = providerSignIn(instance);
  if (signIn === 'github' && !instance.ghToken) return 'Sign in with GitHub first.';
  if (!signIn) {
    const kind = PROVIDER_KINDS[instance.kind] || PROVIDER_KINDS.custom;
    if (!instance.baseUrl?.trim()) return 'Add the server address first.';
    if (!instance.apiKey && instance.auth !== 'none' && !kind.local) return 'Add an API key first.';
  }
  if (!instance.model?.trim()) return 'Choose a model first.';
  return '';
};

// ---------------------------------------------------------------------------
// Model picker: one combobox listing every known model, accepting free text.
// A typed ID that isn't in the list is remembered for next time.
// ---------------------------------------------------------------------------
const ModelCombobox = ({ id, describedBy, value, options, onChange, onCommitCustom }) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = `${id}-list`;
  const current = value || '';
  const query = current.trim().toLowerCase();
  const showAll = !query || options.includes(current);
  const filtered = showAll ? options : options.filter((m) => m.toLowerCase().includes(query));

  const commit = () => {
    setOpen(false);
    setActive(-1);
    const trimmed = current.trim();
    if (trimmed && !options.includes(trimmed)) onCommitCustom(trimmed);
  };

  const pick = (model) => {
    onChange(model);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className='relative'>
      <input
        id={id}
        type='text'
        role='combobox'
        aria-expanded={open && filtered.length > 0}
        aria-controls={listId}
        aria-autocomplete='list'
        aria-describedby={describedBy}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        value={current}
        autoComplete='off'
        spellCheck={false}
        placeholder={options[0] ? `For example ${options[0]}` : 'Model ID'}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onClick={() => setOpen(true)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(filtered.length - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(0, i - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (open && active >= 0 && filtered[active]) pick(filtered[active]);
            else commit();
          } else if (e.key === 'Escape' && open) {
            // Close only this list, not the whole dialog.
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className={`${INPUT_CLASS} pr-12 font-mono`}
      />
      <button
        type='button'
        tabIndex={-1}
        aria-label={open ? 'Hide model list' : 'Show model list'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setOpen((v) => !v);
          document.getElementById(id)?.focus();
        }}
        className='absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-[#635648] hover:text-[#302821] dark:text-[#c9bbaa] dark:hover:text-[#faf3e6] sm:size-10'
      >
        <FiChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden='true' />
      </button>
      {open && filtered.length > 0 && (
        <ul
          id={listId}
          role='listbox'
          aria-label='Models'
          className='absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] p-1 shadow-[0_8px_24px_rgba(48,40,33,0.14)] dark:border-[#463f37] dark:bg-[#21221f] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
        >
          {filtered.map((m, i) => (
            <li
              key={m}
              id={`${listId}-${i}`}
              role='option'
              aria-selected={m === current}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(m)}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-3 font-mono text-sm sm:min-h-9 ${
                i === active
                  ? 'bg-[#e8efe7] text-[#145b43] dark:bg-[#26332b] dark:text-[#88dbb6]'
                  : 'text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
              }`}
            >
              <span className='truncate'>{m}</span>
              {m === current && <FiCheck className='size-4 shrink-0' aria-hidden='true' />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// GitHub Copilot device-flow sign-in: no API key, a short code to enter on
// github.com. Nothing opens by itself (popup blockers stop tabs opened after
// a network wait); the code and an "Open GitHub" button are shown instead.
// ---------------------------------------------------------------------------
const GithubSignIn = ({ instance, patch }) => {
  const [stage, setStage] = useState('idle'); // idle | starting | waiting | fetching-models
  const [device, setDevice] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const timerRef = useRef(null);
  const deadlineRef = useRef(0);
  const hostId = useId();

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (stage !== 'waiting') return undefined;
    const tick = () => setRemaining(msLeft(deadlineRef.current));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [stage]);

  const fetchModels = async (ghToken, ghHost) => {
    try {
      const result = await postJson('/api/admin/ai-test-connection', {
        provider: 'ghcopilot',
        apiKey: ghToken,
        connOpts: { ghHost }
      });
      return Array.isArray(result.models) ? result.models : [];
    } catch {
      return [];
    }
  };

  const poll = async (deviceCode, intervalMs, ghHost) => {
    if (isPastDeadline(deadlineRef.current)) {
      setStage('idle');
      setDevice(null);
      setError('The sign-in code expired before it was approved. Start again to get a new code.');
      return;
    }
    let result;
    try {
      result = await postJson('/api/admin/ai-github-device-poll', { ghHost, deviceCode });
    } catch {
      result = { ok: false, status: 'pending' };
    }
    if (result.status === 'done') {
      setStage('fetching-models');
      const models = await fetchModels(result.token, ghHost);
      patch((p) => ({
        ghToken: result.token,
        ghUser: result.user || '',
        models,
        model: p.model && models.includes(p.model) ? p.model : models[0] || p.model,
        status: 'ok',
        msg: `Signed in${result.user ? ` as ${result.user}` : ''}`,
        validated: true
      }));
      setStage('idle');
      setDevice(null);
      return;
    }
    if (result.status === 'error') {
      setStage('idle');
      setDevice(null);
      setError(result.message || 'GitHub sign-in failed. Start again.');
      return;
    }
    const nextInterval = result.status === 'slow_down' ? intervalMs + 5000 : intervalMs;
    timerRef.current = setTimeout(() => poll(deviceCode, nextInterval, ghHost), nextInterval);
  };

  const startSignIn = async () => {
    setError('');
    setCopied(false);
    setStage('starting');
    try {
      const result = await postJson('/api/admin/ai-github-device-start', { ghHost: instance.ghHost });
      if (!result.ok) {
        setStage('idle');
        setError(result.message || 'Could not start GitHub sign-in. Try again.');
        return;
      }
      setDevice({ userCode: result.userCode, verificationUri: result.verificationUri });
      deadlineRef.current = Date.now() + (result.expiresIn || 900) * 1000;
      setStage('waiting');
      timerRef.current = setTimeout(
        () => poll(result.deviceCode, (result.interval || 5) * 1000, instance.ghHost),
        (result.interval || 5) * 1000
      );
    } catch {
      setStage('idle');
      setError('Could not reach the server to start sign-in. Check your connection and try again.');
    }
  };

  const cancel = () => {
    clearTimeout(timerRef.current);
    setStage('idle');
    setDevice(null);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(device.userCode);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (instance.ghToken) {
    return (
      <StatusNote
        tone='ok'
        action={
          <button
            type='button'
            onClick={() => patch({ ghToken: '', ghUser: '', status: '', msg: '', models: [] })}
            className={QUIET_BUTTON}
          >
            <FiLogOut className='size-4' aria-hidden='true' /> Sign out
          </button>
        }
      >
        <span className='inline-flex items-center gap-1.5 font-semibold'>
          <FiGithub className='size-4' aria-hidden='true' /> Signed in{instance.ghUser ? ` as ${instance.ghUser}` : ''}
        </span>
      </StatusNote>
    );
  }

  return (
    <div className='space-y-3'>
      {!device && (
        <button type='button' onClick={startSignIn} disabled={stage !== 'idle'} className={PRIMARY_BUTTON}>
          {stage === 'starting' ? (
            <FiRefreshCw className='size-4 animate-spin' aria-hidden='true' />
          ) : (
            <FiGithub className='size-4' aria-hidden='true' />
          )}
          {stage === 'starting' ? 'Getting a code…' : 'Sign in with GitHub'}
        </button>
      )}

      {device && (
        <div className='rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] p-4 dark:border-[#463f37] dark:bg-[#2f302b]'>
          <p className='text-sm text-[#302821] dark:text-[#faf3e6]'>Open GitHub and enter this code:</p>
          <p className='my-2 font-mono text-2xl font-bold tracking-[0.2em] text-[#302821] dark:text-[#faf3e6]'>
            {device.userCode}
          </p>
          <div className='flex flex-wrap items-center gap-2'>
            <a href={device.verificationUri} target='_blank' rel='noreferrer' className={PRIMARY_BUTTON}>
              <FiExternalLink className='size-4' aria-hidden='true' /> Open GitHub
            </a>
            <button type='button' onClick={copyCode} className={SECONDARY_BUTTON}>
              {copied ? (
                <FiCheck className='size-4' aria-hidden='true' />
              ) : (
                <FiCopy className='size-4' aria-hidden='true' />
              )}
              {copied ? 'Copied' : 'Copy code'}
            </button>
            <button type='button' onClick={cancel} className={QUIET_BUTTON}>
              Cancel
            </button>
          </div>
          <p role='status' className={`${HINT_CLASS} mt-3`}>
            {stage === 'fetching-models'
              ? 'Signed in. Fetching your Copilot models…'
              : `Waiting for you to approve on GitHub. The code expires in ${formatCountdown(remaining)}.`}
          </p>
        </div>
      )}

      {error && <StatusNote tone='bad'>{error}</StatusNote>}

      <details className='group'>
        <summary
          className={`inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-semibold text-[#145b43] dark:text-[#88dbb6] sm:min-h-9 ${FOCUS_RING}`}
        >
          <FiChevronDown className='size-4 transition-transform group-open:rotate-180' aria-hidden='true' />
          Using GitHub Enterprise?
        </summary>
        <div className='mt-2'>
          <label htmlFor={hostId} className={LABEL_CLASS}>
            GitHub host
          </label>
          <input
            id={hostId}
            type='text'
            value={instance.ghHost || 'github.com'}
            onChange={(e) => patch({ ghHost: e.target.value })}
            placeholder='github.com'
            disabled={stage !== 'idle'}
            className={INPUT_CLASS}
          />
          <p className={HINT_CLASS}>Leave as github.com unless your company runs its own GitHub.</p>
        </div>
      </details>

      <p className={HINT_CLASS}>
        Uses your GitHub Copilot licence (personal, Business or Enterprise). The sign-in token stays only in this
        browser.
      </p>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Claude Code and Codex relays: reuse whatever CLI on this machine is already
// signed in. They check themselves when shown and feed the result into the
// assistant's status, so the list shows the same state as the card.
// ---------------------------------------------------------------------------
const CLI_SETUPS = {
  claudecode: {
    endpoint: '/api/admin/ai-claudecli-status',
    binKey: 'ccBin',
    bodyKey: 'ccBin',
    product: 'Claude Code',
    binName: 'claude',
    signedIn: (r) => `Signed in${r.who ? ` as ${r.who}` : ''}. Ready.`,
    note: 'Works only while this app runs on your own computer with Claude Code (or its VS Code, Cursor or Windsurf extension) installed and signed in. It does not work on the deployed site.'
  },
  codexcli: {
    endpoint: '/api/admin/ai-codexcli-status',
    binKey: 'cxBin',
    bodyKey: 'cxBin',
    product: 'Codex',
    binName: 'codex',
    signedIn: (r) => `Signed in${r.method === 'chatgpt' ? ' with ChatGPT' : ''}. Ready.`,
    note: 'Works only while this app runs on your own computer with the Codex app or CLI installed and signed in with your ChatGPT account. A phone can use it only if it can reach this computer (same Wi-Fi, or a tunnel). It does not work on the deployed site.'
  }
};

const CliSetup = ({ instance, patch, setup }) => {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const pathId = useId();
  const advancedId = useId();

  const check = async (bin) => {
    setChecking(true);
    let next;
    try {
      next = await postJson(setup.endpoint, { [setup.bodyKey]: bin });
    } catch {
      next = { ok: false, message: `Could not reach the server to check ${setup.product}.` };
    }
    const ready = Boolean(next.ok && next.loggedIn);
    setResult(next);
    setChecking(false);
    patch({ status: ready ? 'ok' : 'bad', msg: ready ? setup.signedIn(next) : next.message || 'Not found.' });
  };

  useEffect(() => {
    check(instance[setup.binKey]);
    // Mount-only: the path field below has its own Recheck.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ready = Boolean(result?.ok && result?.loggedIn);

  return (
    <div className='space-y-3'>
      {checking && !result && (
        <StatusNote tone='info'>
          <span className='inline-flex items-center gap-1.5'>
            <FiRefreshCw className='size-4 animate-spin' aria-hidden='true' /> Looking for {setup.product} on this
            computer…
          </span>
        </StatusNote>
      )}
      {result && (
        <StatusNote
          tone={ready ? 'ok' : 'bad'}
          action={
            <button
              type='button'
              onClick={() => check(instance[setup.binKey])}
              disabled={checking}
              className={QUIET_BUTTON}
            >
              <FiRefreshCw className={`size-4 ${checking ? 'animate-spin' : ''}`} aria-hidden='true' />
              {checking ? 'Checking…' : 'Check again'}
            </button>
          }
        >
          {ready ? setup.signedIn(result) : result.message}
        </StatusNote>
      )}
      <button
        type='button'
        onClick={() => setAdvancedOpen((v) => !v)}
        aria-expanded={advancedOpen}
        aria-controls={advancedId}
        className={QUIET_BUTTON}
      >
        <FiChevronDown
          className={`size-4 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
          aria-hidden='true'
        />
        {advancedOpen ? 'Hide the path setting' : 'Not found? Set the path yourself'}
      </button>
      {advancedOpen && (
        <div id={advancedId}>
          <label htmlFor={pathId} className={LABEL_CLASS}>
            Path to {setup.binName}
          </label>
          <input
            id={pathId}
            type='text'
            value={instance[setup.binKey] || ''}
            onChange={(e) => patch({ [setup.binKey]: e.target.value })}
            placeholder='Leave blank to find it automatically'
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
      )}
      <p className={HINT_CLASS}>{setup.note}</p>
    </div>
  );
};

// ---------------------------------------------------------------------------
// One assistant's settings.
// ---------------------------------------------------------------------------
const ProviderDetail = ({ instance, isActive, patch, onTested, onRemove, onSetActive, history, onApplyModel }) => {
  const [corpOpen, setCorpOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const corpId = useId();
  const reasonId = useId();

  const kind = PROVIDER_KINDS[instance.kind] || PROVIDER_KINDS.custom;
  const api = providerApi(instance);
  const signIn = providerSignIn(instance);
  const knownModels = instance.models?.length ? instance.models : kind.fallbackModels || [];
  const reason = missingRequirement(instance);
  const insecure = api === 'openai' && !signIn && instance.insecure;

  const handleTest = async () => {
    if (testing) return;
    if (!instance.baseUrl?.trim()) {
      patch({ status: 'bad', msg: 'Add the server address first, then test again.' });
      return;
    }
    setTesting(true);
    try {
      const result = await postJson('/api/admin/ai-test-connection', {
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
      });
      onTested(result);
    } catch {
      patch({ status: 'bad', msg: 'Could not reach the server to run the test.', validated: false });
    } finally {
      setTesting(false);
    }
  };

  const testMessage = instance.msg || '';
  const friendly = instance.status === 'bad' ? friendlyError(testMessage) : '';

  return (
    <div className='space-y-5'>
      <div className='flex items-start gap-3'>
        <ProviderMark instance={instance} size={36} />
        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <h3 className={`${SUBHEADING_CLASS} break-words`}>{shortName(instance)}</h3>
            {isActive && (
              <span className={IN_USE_TAG}>
                <FiCheck className='size-3.5' aria-hidden='true' /> In use for chat
              </span>
            )}
            {insecure && (
              <span className='inline-flex items-center gap-1 rounded-full bg-[#f8e6df] px-2 py-0.5 text-xs font-semibold text-[#8a2e1a] dark:bg-[#3a2620] dark:text-[#f2b9a6]'>
                <FiAlertTriangle className='size-3.5' aria-hidden='true' /> Certificate check off
              </span>
            )}
          </div>
          <p className='mt-0.5 text-sm text-[#635648] dark:text-[#c9bbaa]'>{kind.blurb}</p>
        </div>
      </div>

      <Field label='Name' hint='How this assistant appears in menus and the model badge.'>
        {({ id, describedBy }) => (
          <input
            id={id}
            aria-describedby={describedBy}
            type='text'
            value={instance.name}
            onChange={(e) => patch({ name: e.target.value })}
            className={INPUT_CLASS}
          />
        )}
      </Field>

      {signIn === 'github' && <GithubSignIn instance={instance} patch={patch} />}
      {(signIn === 'claudecode' || signIn === 'codexcli') && (
        <CliSetup key={instance.id} instance={instance} patch={patch} setup={CLI_SETUPS[signIn]} />
      )}

      {!signIn && (
        <Field
          label='Server address'
          hint={kind.baseUrl ? `The provider’s API address. The usual one is filled in.` : 'The API’s base URL.'}
        >
          {({ id, describedBy }) => (
            <div className='relative'>
              <FiServer
                className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#635648] dark:text-[#c9bbaa]'
                aria-hidden='true'
              />
              <input
                id={id}
                aria-describedby={describedBy}
                type='url'
                value={instance.baseUrl}
                onChange={(e) => patch({ baseUrl: e.target.value, status: '', msg: '' })}
                placeholder={kind.baseUrl || 'https://…'}
                spellCheck={false}
                className={`${INPUT_CLASS} pl-9 font-mono`}
              />
            </div>
          )}
        </Field>
      )}

      {!signIn && (
        <Field
          label={kind.local ? 'API key (optional for a local server)' : 'API key'}
          hint={
            <>
              Stays in this browser. It is never saved to the shared database.
              {kind.keyUrl && (
                <>
                  {' '}
                  <a href={kind.keyUrl} target='_blank' rel='noreferrer' className={LINK_CLASS}>
                    Get a {kind.label} key
                    <FiExternalLink
                      className='ml-1 inline size-3.5 -translate-y-px'
                      aria-label='(opens in a new tab)'
                    />
                  </a>
                </>
              )}
            </>
          }
        >
          {({ id, describedBy }) => (
            <SecretInput
              id={id}
              describedBy={describedBy}
              value={instance.apiKey}
              onChange={(v) => patch({ apiKey: v, status: '', msg: '' })}
              onEnter={handleTest}
              placeholder={kind.keyHint || ''}
              icon={FiKey}
            />
          )}
        </Field>
      )}

      <Field
        label='Model'
        hint={
          instance.status === 'ok' && instance.models?.length
            ? `${instance.models.length} models came back from the provider. Open the list, or type any model ID.`
            : 'Open the list, or type any model ID. Testing the connection fetches the full list.'
        }
      >
        {({ id, describedBy }) => (
          <ModelCombobox
            id={id}
            describedBy={describedBy}
            value={instance.model}
            options={knownModels}
            onChange={(m) => patch({ model: m })}
            onCommitCustom={onApplyModel}
          />
        )}
      </Field>
      {history.length > 0 && (
        <div className='-mt-3 flex flex-wrap items-center gap-1.5'>
          <span className='text-xs text-[#635648] dark:text-[#c9bbaa]'>Recent:</span>
          {history.map((m) => (
            <button
              key={m}
              type='button'
              onClick={() => onApplyModel(m)}
              aria-pressed={instance.model === m}
              className={`inline-flex min-h-11 items-center rounded-full border px-3 font-mono text-xs transition sm:min-h-8 ${FOCUS_RING} ${
                instance.model === m
                  ? 'border-[#145b43] bg-[#e8efe7] text-[#145b43] dark:border-[#88dbb6] dark:bg-[#26332b] dark:text-[#88dbb6]'
                  : 'border-[#dfd7c8] text-[#302821] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:text-[#faf3e6] dark:hover:bg-[#2f302b]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      )}

      {!signIn && (
        <div className='space-y-3'>
          <button type='button' onClick={handleTest} disabled={testing} className={SECONDARY_BUTTON}>
            {testing ? (
              <FiRefreshCw className='size-4 animate-spin' aria-hidden='true' />
            ) : (
              <FiZap className='size-4' aria-hidden='true' />
            )}
            {testing ? 'Testing…' : 'Test connection'}
          </button>
          {!testing && testMessage && instance.status === 'ok' && (
            <StatusNote
              tone='ok'
              action={
                !isActive && (
                  <button type='button' onClick={onSetActive} className={QUIET_BUTTON}>
                    Use for chat
                  </button>
                )
              }
            >
              {testMessage === 'Connected' || !testMessage ? 'Connected.' : testMessage}
              {isActive ? ' This assistant is used for chat.' : ''}
            </StatusNote>
          )}
          {!testing && testMessage && instance.status === 'bad' && (
            <StatusNote tone='bad'>
              {friendly || testMessage}
              {friendly && (
                <details className='mt-1.5'>
                  <summary
                    className={`cursor-pointer text-xs font-semibold underline underline-offset-2 ${FOCUS_RING}`}
                  >
                    Provider’s message
                  </summary>
                  <p className='mt-1 break-all font-mono text-xs'>{testMessage}</p>
                </details>
              )}
            </StatusNote>
          )}
        </div>
      )}

      {api === 'openai' && !signIn && (
        <div className='rounded-lg border border-[#dfd7c8] dark:border-[#463f37]'>
          <button
            type='button'
            onClick={() => setCorpOpen((v) => !v)}
            aria-expanded={corpOpen}
            aria-controls={corpId}
            className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-semibold text-[#302821] hover:bg-[#f7f1e3] dark:text-[#faf3e6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
          >
            <span>
              Corporate and network options
              <span className='block text-xs font-normal text-[#635648] dark:text-[#c9bbaa]'>
                Azure, proxies, custom headers, self-signed certificates
              </span>
            </span>
            <FiChevronDown
              className={`size-4 shrink-0 transition-transform ${corpOpen ? 'rotate-180' : ''}`}
              aria-hidden='true'
            />
          </button>
          {corpOpen && (
            <div id={corpId} className='space-y-4 border-t border-[#dfd7c8] p-3 dark:border-[#463f37]'>
              <Field label='How the key is sent'>
                {({ id }) => (
                  <select
                    id={id}
                    value={instance.auth}
                    onChange={(e) => patch({ auth: e.target.value, status: '', msg: '' })}
                    className={INPUT_CLASS}
                  >
                    <option value='bearer'>Authorization: Bearer header (most providers)</option>
                    <option value='api-key'>api-key header (Azure OpenAI)</option>
                    <option value='header'>A custom header</option>
                    <option value='none'>No key needed</option>
                  </select>
                )}
              </Field>
              {instance.auth === 'header' && (
                <Field label='Header name'>
                  {({ id }) => (
                    <input
                      id={id}
                      type='text'
                      value={instance.authHeader}
                      onChange={(e) => patch({ authHeader: e.target.value })}
                      placeholder='X-Api-Key'
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  )}
                </Field>
              )}
              <Field label='API version (Azure only)'>
                {({ id }) => (
                  <input
                    id={id}
                    type='text'
                    value={instance.apiVersion}
                    onChange={(e) => patch({ apiVersion: e.target.value })}
                    placeholder='2024-06-01'
                    className={`${INPUT_CLASS} font-mono`}
                  />
                )}
              </Field>
              <Field label='Proxy'>
                {({ id }) => (
                  <input
                    id={id}
                    type='text'
                    value={instance.proxy}
                    onChange={(e) => patch({ proxy: e.target.value })}
                    placeholder='http://proxy.company.com:8080'
                    className={`${INPUT_CLASS} font-mono`}
                  />
                )}
              </Field>
              <Field label='Extra headers' hint='One per line, as Name: value.'>
                {({ id, describedBy }) => (
                  <textarea
                    id={id}
                    aria-describedby={describedBy}
                    value={instance.headers}
                    onChange={(e) => patch({ headers: e.target.value })}
                    rows={2}
                    className={`${INPUT_CLASS} py-2.5 font-mono`}
                  />
                )}
              </Field>
              <label className='flex min-h-11 cursor-pointer items-start gap-3 text-sm text-[#302821] dark:text-[#faf3e6]'>
                <input
                  type='checkbox'
                  checked={Boolean(instance.insecure)}
                  onChange={(e) => patch({ insecure: e.target.checked })}
                  className={`mt-0.5 size-5 shrink-0 accent-[#a3361f] ${FOCUS_RING}`}
                />
                <span>
                  <span className='font-semibold'>Skip the certificate check (unsafe)</span>
                  <span className='block text-xs leading-relaxed text-[#635648] dark:text-[#c9bbaa]'>
                    Only for a company server with a self-signed certificate. With this on, anyone on the network could
                    read or change what is sent, including the key.
                  </span>
                </span>
              </label>
              <label className='flex min-h-11 cursor-pointer items-start gap-3 text-sm text-[#302821] dark:text-[#faf3e6]'>
                <input
                  type='checkbox'
                  checked={Boolean(instance.local)}
                  onChange={(e) => patch({ local: e.target.checked ? true : null })}
                  className={`mt-0.5 size-5 shrink-0 accent-[#145b43] ${FOCUS_RING}`}
                />
                <span>
                  <span className='font-semibold'>Treat as a local server</span>
                  <span className='block text-xs leading-relaxed text-[#635648] dark:text-[#c9bbaa]'>
                    No key is required, and it counts as on-device in privacy notes.
                  </span>
                </span>
              </label>
            </div>
          )}
        </div>
      )}

      <div className='flex flex-wrap items-start justify-between gap-3 border-t border-[#dfd7c8] pt-4 dark:border-[#463f37]'>
        <button type='button' onClick={onRemove} className={DANGER_QUIET_BUTTON}>
          <FiTrash2 className='size-4' aria-hidden='true' /> Remove
        </button>
        <div className='flex flex-col items-end gap-1 text-right'>
          {isActive ? (
            <span className={`${IN_USE_TAG} min-h-10 px-3 text-sm`}>
              <FiCheck className='size-4' aria-hidden='true' /> In use for chat
            </span>
          ) : (
            <button
              type='button'
              onClick={onSetActive}
              disabled={Boolean(reason)}
              aria-describedby={reason ? reasonId : undefined}
              className={PRIMARY_BUTTON}
            >
              Use for chat
            </button>
          )}
          {!isActive && reason && (
            <p id={reasonId} className='text-xs text-[#635648] dark:text-[#c9bbaa]'>
              {reason}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

// Picks the kind for a new assistant, inline in the detail pane rather than
// as a floating menu inside the scroll area.
const KindPicker = ({ onPick, onCancel }) => {
  const firstRef = useRef(null);
  useEffect(() => {
    firstRef.current?.focus();
  }, []);
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className='mb-1 flex items-center justify-between gap-2'>
        <h3 className={SUBHEADING_CLASS}>Add an assistant</h3>
        <button type='button' onClick={onCancel} className={QUIET_BUTTON} aria-label='Cancel adding an assistant'>
          <FiX className='size-4' aria-hidden='true' /> Cancel
        </button>
      </div>
      <p className={`${HINT_CLASS} mb-3 mt-0`}>
        Pick where the model runs. You can add more than one of each kind, for example a work and a personal OpenAI key.
      </p>
      <ul className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
        {PROVIDER_KIND_IDS.map((kindId, i) => (
          <li key={kindId}>
            <button
              ref={i === 0 ? firstRef : undefined}
              type='button'
              onClick={() => onPick(kindId)}
              className={`flex min-h-11 w-full items-start gap-3 rounded-lg border border-[#dfd7c8] bg-[#fcf8ef] p-3 text-left transition hover:border-[#145b43] hover:bg-[#f7f1e3] dark:border-[#463f37] dark:bg-[#21221f] dark:hover:border-[#88dbb6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
            >
              <ProviderMark instance={{ kind: kindId, name: PROVIDER_KINDS[kindId].label }} size={28} />
              <span className='min-w-0'>
                <span className='block text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>
                  {PROVIDER_KINDS[kindId].label}
                </span>
                <span className='mt-0.5 block text-xs leading-relaxed text-[#635648] dark:text-[#c9bbaa]'>
                  {PROVIDER_KINDS[kindId].blurb}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

// The assistants list and detail. Controlled: SettingsModal owns `config`,
// saves it automatically, and shows an Undo for `onUndoable` changes.
export const AiProviderSettingsPanel = ({ config, update, onUndoable }) => {
  const [selectedId, setSelectedId] = useState(() => config.activeProviderId || config.providers?.[0]?.id || '');
  const [adding, setAdding] = useState(false);
  // Phones show the list or one assistant, never both stacked.
  const [view, setView] = useState('list');
  const backRef = useRef(null);
  const listRef = useRef(null);
  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const providers = config.providers || [];
  const selected = providers.find((p) => p.id === selectedId) || providers[0] || null;
  const explicit = providers.find((p) => p.id === config.activeProviderId) || null;
  const effective = getActiveProviderInstance(config);

  const isPhone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;

  // On phones the list gives way to one assistant; move focus with it. The
  // kind picker focuses its own first option instead.
  const showDetail = ({ focusBack = true } = {}) => {
    setView('detail');
    if (focusBack && isPhone()) requestAnimationFrame(() => backRef.current?.focus());
  };

  const showList = () => {
    setView('list');
    setAdding(false);
    requestAnimationFrame(() => listRef.current?.querySelector('[aria-pressed="true"], button')?.focus());
  };

  const patchInstance = (id, patch) =>
    update((prev) => {
      let changed = false;
      const nextProviders = prev.providers.map((p) => {
        if (p.id !== id) return p;
        const delta = typeof patch === 'function' ? patch(p) : patch;
        if (Object.keys(delta).every((k) => p[k] === delta[k])) return p;
        changed = true;
        return { ...p, ...delta };
      });
      return changed ? { ...prev, providers: nextProviders } : prev;
    });

  const setActive = (id) => {
    const before = config;
    const target = providers.find((p) => p.id === id);
    update((prev) => ({ ...prev, activeProviderId: id }));
    onUndoable?.(`${shortName(target)} is now used for chat`, before);
  };

  // A successful test is the moment an assistant becomes usable: if nothing
  // else is ready for chat, this one is used straight away. The decision is
  // made from the latest config (the test may have taken a while).
  const handleTested = (id, result) => {
    const before = configRef.current;
    const chosen = before.providers.find((p) => p.id === before.activeProviderId);
    const applyResult = (p) => {
      const models = Array.isArray(result.models) && result.models.length ? result.models : p.models;
      const model = p.model && models.includes(p.model) ? p.model : p.model || models[0] || '';
      const count = Array.isArray(result.models) ? result.models.length : 0;
      return {
        ...p,
        status: result.ok ? 'ok' : 'bad',
        msg: result.ok ? `Connected.${count ? ` ${count} models found.` : ''}` : result.message || 'Connection failed.',
        validated: Boolean(result.ok),
        models,
        model
      };
    };
    const target = before.providers.find((p) => p.id === id);
    const activate = Boolean(result.ok && target && isProviderReady(applyResult(target)) && !isProviderReady(chosen));
    update((prev) => ({
      ...prev,
      providers: prev.providers.map((p) => (p.id === id ? applyResult(p) : p)),
      activeProviderId: activate ? id : prev.activeProviderId
    }));
    if (activate) onUndoable?.(`Connected. ${shortName(target)} is now used for chat`, before);
  };

  const addInstance = (kindId) => {
    const instance = blankProviderInstance(kindId);
    update((prev) => ({ ...prev, providers: [...prev.providers, instance] }));
    setSelectedId(instance.id);
    setAdding(false);
    showDetail();
  };

  const removeInstance = (id) => {
    const before = config;
    const target = providers.find((p) => p.id === id);
    const nextSelected = providers.find((p) => p.id !== id)?.id || '';
    update((prev) => ({
      ...prev,
      providers: prev.providers.filter((p) => p.id !== id),
      activeProviderId: prev.activeProviderId === id ? '' : prev.activeProviderId
    }));
    setSelectedId(nextSelected);
    if (isPhone()) showList();
    onUndoable?.(`Removed ${shortName(target)}`, before, () => setSelectedId(id));
  };

  const applyModel = (id, modelId) =>
    update((prev) => {
      const withHistory = rememberCustomModel(prev, id, modelId);
      return {
        ...withHistory,
        providers: withHistory.providers.map((p) => (p.id === id ? { ...p, model: modelId } : p))
      };
    });

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[#dfd7c8] bg-[#f7f1e3] px-3 py-2.5 text-sm dark:border-[#463f37] dark:bg-[#2f302b]'>
        {effective ? (
          <>
            <ProviderMark instance={effective} size={22} />
            <span className='min-w-0 flex-1 text-[#302821] dark:text-[#faf3e6]'>
              Chat uses <strong className='font-semibold'>{shortName(effective)}</strong>
              <span className='text-[#635648] dark:text-[#c9bbaa]'> · </span>
              <span className='font-mono text-[#635648] dark:text-[#c9bbaa]'>{effective.model}</span>
              {effective.id !== explicit?.id && (
                <span className='block text-xs text-[#635648] dark:text-[#c9bbaa]'>
                  It is the first assistant that is ready. Choose another with “Use for chat”.
                </span>
              )}
            </span>
          </>
        ) : (
          <span className='text-[#302821] dark:text-[#faf3e6]'>
            <strong className='font-semibold'>No assistant is ready yet.</strong>{' '}
            <span className='text-[#635648] dark:text-[#c9bbaa]'>Pick one, add its key, and test it.</span>
          </span>
        )}
      </div>

      <div className='grid grid-cols-1 rounded-xl border border-[#dfd7c8] dark:border-[#463f37] lg:grid-cols-[220px_minmax(0,1fr)]'>
        <aside
          aria-label='Assistants'
          className={`rounded-xl bg-[#f7f1e3]/60 p-2.5 dark:bg-[#191a18]/40 lg:rounded-r-none lg:border-r lg:border-[#dfd7c8] lg:dark:border-[#463f37] ${
            view === 'detail' ? 'max-lg:hidden' : ''
          }`}
        >
          <h3 className='px-1.5 pb-2 pt-1 text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>Assistants</h3>
          <ul ref={listRef} className='space-y-1'>
            {providers.map((p) => {
              const st = statusOf(p);
              const isSel = selected?.id === p.id && !adding;
              return (
                <li key={p.id}>
                  <button
                    type='button'
                    onClick={() => {
                      setSelectedId(p.id);
                      setAdding(false);
                      showDetail();
                    }}
                    aria-pressed={isSel}
                    className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${FOCUS_RING} ${
                      isSel ? 'bg-[#e8efe7] dark:bg-[#26332b]' : 'hover:bg-[#fcf8ef] dark:hover:bg-[#2f302b]'
                    }`}
                  >
                    <ProviderMark instance={p} size={24} />
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate text-sm font-semibold text-[#302821] dark:text-[#faf3e6]'>
                        {shortName(p)}
                      </span>
                      <span className={`block truncate text-xs ${STATUS_TEXT[st.tone]}`}>{st.label}</span>
                    </span>
                    {config.activeProviderId === p.id && (
                      <span className={IN_USE_TAG}>
                        <FiCheck className='size-3' aria-hidden='true' />
                        In use
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type='button'
            onClick={() => {
              setAdding(true);
              showDetail({ focusBack: false });
            }}
            aria-expanded={adding}
            className={`mt-2 flex min-h-11 w-full items-center gap-2 rounded-lg border border-dashed border-[#c9bba6] px-2.5 text-sm font-semibold text-[#145b43] transition hover:border-[#145b43] hover:bg-[#fcf8ef] dark:border-[#5a5148] dark:text-[#88dbb6] dark:hover:border-[#88dbb6] dark:hover:bg-[#2f302b] ${FOCUS_RING}`}
          >
            <FiPlus className='size-4' aria-hidden='true' /> Add an assistant
          </button>
        </aside>

        <section
          aria-label={adding ? 'Add an assistant' : selected ? `${shortName(selected)} settings` : 'Assistant'}
          className={`p-3 sm:p-4 ${view === 'list' ? 'max-lg:hidden' : ''}`}
        >
          <button ref={backRef} type='button' onClick={showList} className={`${QUIET_BUTTON} -ml-2 mb-2 lg:hidden`}>
            <FiArrowLeft className='size-4' aria-hidden='true' /> All assistants
          </button>
          {adding ? (
            <KindPicker
              onPick={addInstance}
              onCancel={() => {
                setAdding(false);
                if (isPhone()) showList();
              }}
            />
          ) : selected ? (
            <ProviderDetail
              key={selected.id}
              instance={selected}
              isActive={config.activeProviderId === selected.id}
              patch={(delta) => patchInstance(selected.id, delta)}
              onTested={(result) => handleTested(selected.id, result)}
              onRemove={() => removeInstance(selected.id)}
              onSetActive={() => setActive(selected.id)}
              history={config.customModelHistory?.[selected.id] || []}
              onApplyModel={(modelId) => applyModel(selected.id, modelId)}
            />
          ) : (
            <p className='text-sm text-[#635648] dark:text-[#c9bbaa]'>Add an assistant to get started.</p>
          )}
        </section>
      </div>
    </div>
  );
};

export default AiProviderSettingsPanel;
