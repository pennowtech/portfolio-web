// Relays chat turns through OpenAI's Codex CLI already signed in on this
// computer (reuses your ChatGPT Plus/Pro subscription, no API key) --
// mirrors utils/claudeCli.js's design: local-only, defensive, never throws
// for the routine "not installed here" case so it can never crash this
// process or affect the deployed site, which has neither Codex nor Claude
// Code installed.
//
// Every detail below (flag names, event shapes, login status text) was
// confirmed by running the actual installed `codex.exe` on this machine
// (`codex exec --help`, `codex login status`, a live `codex exec --json`
// call), not guessed -- except the exact shape of a *successful* turn's
// final-answer event, which this machine's corporate network blocked
// before completing (Codex's backend calls were intercepted by a Zscaler
// gateway). The parser below is written to tolerate a couple of plausible
// event-name variants for that one case rather than assume a single shape.
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export class CodexCliError extends Error {}

const isWindows = process.platform === 'win32';

const homeDir = () => {
  try {
    return os.homedir() || null;
  } catch {
    return null;
  }
};

// The desktop "ChatGPT"/"Codex" app ships as a Windows Store (MSIX)
// package, not a plain PATH-visible binary -- its real CLI lives at
// <InstallLocation>\app\resources\codex.exe. The parent `WindowsApps`
// folder denies directory listing even to the owning user (by design, a
// Windows Store security measure), so the install location can't be found
// by scanning it directly; `Get-AppxPackage` is the one API allowed to
// resolve it. Resolved once per process and cached, since spawning
// PowerShell just to look this up on every chat turn would be wasteful.
let cachedWindowsAppxPath; // undefined = not yet tried, null = tried and not found, string = found
const resolveWindowsAppxCodex = () => {
  if (!isWindows) return null;
  if (cachedWindowsAppxPath !== undefined) return cachedWindowsAppxPath;
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "(Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction SilentlyContinue).InstallLocation"
      ],
      { timeout: 8000, windowsHide: true }
    )
      .toString()
      .trim();
    const candidate = out ? path.join(out, 'app', 'resources', 'codex.exe') : null;
    cachedWindowsAppxPath = candidate && existsSync(candidate) ? candidate : null;
  } catch {
    cachedWindowsAppxPath = null;
  }
  return cachedWindowsAppxPath;
};

// Searches PATH, then common install locations, then the Windows Store
// app package. Returns null (never throws) when nothing is found.
export const findCodexBinary = (explicitPath) => {
  const trimmed = String(explicitPath || '').trim();
  if (trimmed) {
    const stem = path.basename(trimmed, path.extname(trimmed)).toLowerCase();
    if (stem !== 'codex') return null;
    return existsSync(trimmed) ? trimmed : null;
  }

  const names = isWindows ? ['codex.exe', 'codex.cmd'] : ['codex'];
  const pathDirs = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        if (existsSync(candidate)) return candidate;
      } catch {
        // inaccessible directory -- keep searching
      }
    }
  }

  const home = homeDir();
  if (home) {
    for (const name of names) {
      const candidate = path.join(home, '.local', 'bin', name);
      if (existsSync(candidate)) return candidate;
    }
  }
  if (isWindows && process.env.APPDATA) {
    const candidate = path.join(process.env.APPDATA, 'npm', 'codex.cmd');
    if (existsSync(candidate)) return candidate;
  }

  return resolveWindowsAppxCodex();
};

export const runCodex = (exe, args, { timeoutMs = 600000, cwd } = {}) =>
  new Promise((resolve, reject) => {
    let child;
    try {
      // stdin is 'ignore', not piped: codex exec still checks for piped
      // stdin to append as extra context even with a positional prompt,
      // and docs/community reports note it can hang waiting for stdin to
      // close if that pipe is left open -- closing it is the one thing
      // that's cheap to always do, and the prompt is always passed as an
      // explicit argument below anyway, so no input is lost either way.
      child = spawn(exe, args, { cwd: cwd || undefined, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (error) {
      reject(new CodexCliError(`${exe}: ${error.message || error}`));
      return;
    }

    let out = '';
    let err = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new CodexCliError('Codex took too long to answer and was stopped.'));
    }, timeoutMs);

    // Without this listener, a spawn-level failure (e.g. a stale resolved
    // path whose file was removed) emits an unhandled 'error' event and can
    // crash the whole Node process -- exactly what must never happen here.
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new CodexCliError(`${exe}: ${error.message || error}`));
    });

    child.stdout.on('data', (chunk) => {
      out += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      err += chunk.toString();
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, out, err });
    });
  });

const run = async (bin, args, opts) => {
  const exe = findCodexBinary(bin);
  if (!exe) {
    throw new CodexCliError(
      'Codex was not found on this server. Install the Codex app or CLI and sign in with your ChatGPT account. This only works when the app runs locally.'
    );
  }
  return runCodex(exe, args, opts);
};

const cut = (text, max) => {
  const str = String(text || '');
  return str.length > max ? `${str.slice(0, max - 1)}\u2026` : str;
};

// `codex login status` prints plain text (no --json option), e.g.
// "Logged in using ChatGPT" or an API-key/"not logged in" variant --
// confirmed by actually running it.
export const codexAuthStatus = async (bin) => {
  const result = await run(bin, ['login', 'status'], { timeoutMs: 30000 });
  const text = `${result.out}${result.err}`.trim();
  const loggedIn = /logged in/i.test(text) && !/not logged in/i.test(text);
  return {
    loggedIn,
    method: /using chatgpt/i.test(text) ? 'chatgpt' : /api key/i.test(text) ? 'api-key' : '',
    raw: cut(text, 300)
  };
};

// Parses each stdout line as JSON, skipping anything that isn't (stray log
// lines have been observed interleaved with the JSONL events on a real
// run). Real, confirmed event types: thread.started, turn.started,
// turn.completed, turn.failed, item.started, item.completed, error. The
// final answer's exact item shape inside item.completed could not be
// confirmed live on this network (see file header); both "agent_message"
// and the older "assistant_message" item type are accepted, and a few
// plausible text field names are tried, so a later/older CLI build still
// works rather than silently returning nothing.
const parseEvents = (stdout) =>
  stdout
    .split('\n')
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

const ANSWER_ITEM_TYPES = new Set(['agent_message', 'assistant_message', 'message']);

const extractFinalText = (events) => {
  let text = '';
  for (const event of events) {
    if (event.type === 'item.completed' && event.item && ANSWER_ITEM_TYPES.has(event.item.type)) {
      text = event.item.text ?? event.item.message ?? event.item.content ?? text;
    }
  }
  return String(text || '').trim();
};

const findFailure = (events) => {
  const failed = events.find((e) => e.type === 'turn.failed');
  if (failed) return failed.error?.message || 'Codex reported an error.';
  const toplevelError = [...events].reverse().find((e) => e.type === 'error');
  return toplevelError?.message || '';
};

const extractToolCalls = (text) => {
  const stripped = String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end < start || start > 400) return null;
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1));
    if (!parsed || !Array.isArray(parsed.tool_calls)) return null;
    return {
      pre: stripped.slice(0, start).trim(),
      calls: parsed.tool_calls
        .filter((c) => c && c.name)
        .map((c, i) => ({
          id: `cx_${Date.now().toString(36)}_${i}`,
          name: c.name,
          args: c.arguments || c.args || c.input || {}
        }))
    };
  } catch {
    return null;
  }
};

// Codex has no equivalent of Claude Code's `--tools ''` full tool
// kill-switch, and `codex exec --help` on this installed build has no
// `--ask-for-approval` flag at all (that belongs to the interactive
// `codex` command, not `exec` -- passing it errors with "unexpected
// argument"). `--sandbox read-only` on its own is still the right safe
// choice for `exec`: it can't write files or run shell commands, and a
// live run confirmed `exec` already auto-rejects any approval request
// itself ("codex exec runs non-interactively and immediately rejects
// approval requests it receives"), so nothing here can hang waiting for a
// human either.
const SAFE_SANDBOX_ARGS = ['--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral'];

const codexTempDir = () => {
  try {
    const dir = path.join(os.tmpdir(), 'portfolio-web-codex-run');
    mkdirSync(dir, { recursive: true });
    return dir;
  } catch {
    return null;
  }
};

const writeTempImages = (imageDataUrls) => {
  const dir = codexTempDir();
  if (!dir || !imageDataUrls?.length) return [];
  const paths = [];
  imageDataUrls.forEach((dataUrl, i) => {
    const match = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl || '');
    if (!match) return;
    const ext = match[1].split('+')[0].replace(/[^a-z0-9]/gi, '') || 'png';
    const file = path.join(dir, `att-${Date.now().toString(36)}-${i}.${ext}`);
    try {
      writeFileSync(file, Buffer.from(match[2], 'base64'));
      paths.push(file);
    } catch {
      // skip an image that fails to write rather than failing the whole turn
    }
  });
  return paths;
};

const cleanupTempFiles = (paths) => {
  paths.forEach((file) => {
    try {
      rmSync(file, { force: true });
    } catch {
      // best-effort cleanup only
    }
  });
};

// Same bespoke tool-calling-over-plain-text protocol as Claude Code's
// relay (see utils/claudeCli.js's buildPrompt): Codex exec has no API for
// injecting custom tool/function schemas, only its own built-in
// file/shell/MCP tools, so the agent loop's tools are described in the
// prompt text itself and parsed back out of the final answer.
const buildPrompt = (systemPrompt, messages, tools) => {
  const toolSpec = tools?.length
    ? 'TOOLS\nTo use tools, reply with ONLY this JSON and nothing else:\n{"tool_calls":[{"name":"<tool name>","arguments":{...}}]}\n' +
      'You get the results in the next message. Several calls in one reply are fine. When you are done, give the final answer as plain text without JSON.\n\n' +
      tools
        .map((t) => `- ${t.name}: ${t.description}\n  arguments: ${JSON.stringify(t.parameters?.properties || {})}`)
        .join('\n')
    : '';
  const lines = messages.map((m) => {
    if (m.role === 'user') return `USER:\n${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`;
    if (m.role === 'tool') return `TOOL RESULT (${m.name || m.toolCallId}):\n${JSON.stringify(m.content ?? null)}`;
    if (m.role === 'assistant') {
      const calls = m.toolCalls?.length
        ? JSON.stringify({ tool_calls: m.toolCalls.map((c) => ({ name: c.name, arguments: c.args || {} })) })
        : '';
      return `ASSISTANT:\n${m.content || ''}${calls ? (m.content ? '\n' : '') + calls : ''}`;
    }
    return '';
  });
  return (
    `<instructions>\n${systemPrompt}${toolSpec ? `\n\n${toolSpec}` : ''}\n</instructions>\n\n` +
    `<conversation>\n${lines.join('\n\n')}\n</conversation>\n\nContinue as ASSISTANT.${tools?.length ? ' Reply with only the tool_calls JSON, or with the final answer as plain text.' : ''}`
  );
};

// One agent-loop turn via the CLI, normalized to the same
// {text, toolCalls, finishReason} shape every other provider returns.
export const codexCliTurn = async ({ model, systemPrompt, messages, tools, bin, signal, imageDataUrls }) => {
  const exe = findCodexBinary(bin);
  if (!exe) {
    throw new CodexCliError(
      'Codex was not found on this server. This assistant only works when the app runs locally with Codex installed and signed in with your ChatGPT account.'
    );
  }
  const imagePaths = writeTempImages(imageDataUrls);
  try {
    const prompt = buildPrompt(systemPrompt, messages, tools);
    const args = [
      'exec',
      '--json',
      ...SAFE_SANDBOX_ARGS,
      ...(model ? ['--model', model] : []),
      ...imagePaths.flatMap((p) => ['--image', p]),
      prompt
    ];
    const resultPromise = runCodex(exe, args, { timeoutMs: 600000 });
    const result = signal
      ? await Promise.race([
          resultPromise,
          new Promise((_, reject) => {
            if (signal.aborted) reject(new CodexCliError('Aborted'));
            signal.addEventListener('abort', () => reject(new CodexCliError('Aborted')));
          })
        ])
      : await resultPromise;

    const events = parseEvents(result.out);
    const failure = findFailure(events);
    if (failure) {
      if (/authenticat|log ?in|sign in|credential|expired|not logged in/i.test(failure)) {
        throw new CodexCliError(
          `Codex is not signed in on this computer (or the sign-in expired). Sign in via the Codex app or CLI.\n${cut(failure, 200)}`
        );
      }
      throw new CodexCliError(cut(failure, 400));
    }
    const text = extractFinalText(events);
    if (!text && !events.length) {
      throw new CodexCliError(
        cut(result.err || result.out || `Codex stopped (exit ${result.code}) with no recognizable output.`, 400)
      );
    }
    const toolCalls = tools?.length ? extractToolCalls(text) : null;
    if (toolCalls?.calls?.length)
      return { text: toolCalls.pre, toolCalls: toolCalls.calls, finishReason: 'tool_calls' };
    return { text, toolCalls: [], finishReason: 'stop' };
  } finally {
    cleanupTempFiles(imagePaths);
  }
};
