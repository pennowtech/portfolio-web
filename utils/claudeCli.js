// Relays chat turns through the Claude Code CLI already signed in on this
// computer (shared with the VS Code/Cursor/Windsurf extension's own
// sign-in) -- ported from the architecture project's Tauri desktop app
// (desktop/src-tauri/src/main.rs's claude_bin/editor_claude/claude_cli, and
// ai_assistant.py's ccRun/ccStatus/ccTurn) rather than invented fresh here.
//
// This only works when the Next.js process itself runs on a machine that
// has the CLI -- i.e. local dev, never a deployed server. Every function
// here is defensive about that: a missing binary, a missing home directory,
// or a spawn failure all resolve to a normal "not available" result, never
// a thrown error that could 500 a route or crash the process. No code here
// runs at import time -- it all happens lazily inside a request.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export class ClaudeCliError extends Error {}

const isWindows = process.platform === 'win32';

const homeDir = () => {
  try {
    return os.homedir() || null;
  } catch {
    return null;
  }
};

// Newest-wins scan of the Claude Code CLI binary that the VS Code (or
// Insiders/Cursor/Windsurf) extension brings along:
// <home>/<editor>/extensions/anthropic.claude-code-<version>.../resources/native-binary/claude[.exe]
const EDITOR_DIRS = ['.vscode', '.vscode-insiders', '.cursor', '.windsurf', '.vscode-server', '.vscode-oss'];

const editorClaude = () => {
  const home = homeDir();
  if (!home) return null;
  const exeName = isWindows ? 'claude.exe' : 'claude';
  let best = null; // { version: number[], path }
  for (const editorDir of EDITOR_DIRS) {
    let entries;
    try {
      entries = readdirSync(path.join(home, editorDir, 'extensions'), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const name = entry.name.toLowerCase();
      if (!name.startsWith('anthropic.claude-code-')) continue;
      const candidate = path.join(home, editorDir, 'extensions', entry.name, 'resources', 'native-binary', exeName);
      if (!existsSync(candidate)) continue;
      const rest = name.slice('anthropic.claude-code-'.length);
      const version = rest
        .split('-')[0]
        .split('.')
        .map((n) => parseInt(n, 10) || 0);
      if (!best || compareVersions(version, best.version) > 0) best = { version, path: candidate };
    }
  }
  return best?.path || null;
};

const compareVersions = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

// Searches PATH, then common install locations, then the editor extensions
// above. Returns null (never throws) when nothing is found -- the caller
// decides how to report that.
export const findClaudeBinary = (explicitPath) => {
  const trimmed = String(explicitPath || '').trim();
  if (trimmed) {
    const stem = path.basename(trimmed, path.extname(trimmed)).toLowerCase();
    if (stem !== 'claude') return null;
    return existsSync(trimmed) ? trimmed : null;
  }

  const names = isWindows ? ['claude.exe', 'claude.cmd'] : ['claude'];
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
    const candidate = path.join(process.env.APPDATA, 'npm', 'claude.cmd');
    if (existsSync(candidate)) return candidate;
  }

  return editorClaude();
};

// Runs `claude` once with `args`, `input` on stdin; resolves {code, out, err}.
// Rejects only for genuine spawn/timeout failures, each wrapped in
// ClaudeCliError with a message safe to show the user.
export const runClaude = (exe, args, input, { timeoutMs = 600000, cwd } = {}) =>
  new Promise((resolve, reject) => {
    let child;
    try {
      const env = { ...process.env };
      delete env.CLAUDECODE; // avoid the CLI thinking it's being run from inside itself
      child = spawn(exe, args, { cwd: cwd || undefined, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env });
    } catch (error) {
      reject(new ClaudeCliError(`${exe}: ${error.message || error}`));
      return;
    }

    let out = '';
    let err = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new ClaudeCliError('Claude Code took too long to answer and was stopped.'));
    }, timeoutMs);

    // A spawn-level failure (binary not executable, ENOENT despite existsSync
    // racing a deletion, permissions...) emits 'error', not 'exit' -- without
    // this listener Node treats it as an unhandled error and can crash the
    // process, which is exactly what must never happen on a shared server.
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new ClaudeCliError(`${exe}: ${error.message || error}`));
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

    try {
      child.stdin.write(input || '');
      child.stdin.end();
    } catch {
      // the process may have already exited; 'close' above still fires
    }
  });

// Pulls the last JSON object out of a CLI reply -- claude -p --output-format
// json sometimes wraps it in stray text/fences, same lenient extraction as
// the architecture project's lastJson/ccCalls.
const lastJson = (text) => {
  const trimmed = String(text || '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through to a looser extraction below
  }
  const start = trimmed.indexOf('{');
  if (start < 0) return null;
  try {
    return JSON.parse(trimmed.slice(start));
  } catch {
    return null;
  }
};

const run = async (bin, args, input, opts) => {
  const exe = findClaudeBinary(bin);
  if (!exe) {
    throw new ClaudeCliError(
      'Claude Code was not found on this server. Install the Claude Code extension in VS Code (or Claude Code itself), or enter the full path to claude in AI settings. This only works when the app runs locally.'
    );
  }
  return runClaude(exe, args, input, opts);
};

// {loggedIn, email/account info} from `claude auth status`.
export const claudeAuthStatus = async (bin) => {
  const result = await run(bin, ['auth', 'status'], '', { timeoutMs: 60000 });
  const json = lastJson(result.out);
  if (!json) throw new ClaudeCliError(cut(result.err || result.out || 'Claude Code did not answer.', 300));
  return json;
};

export const claudeWhoAmI = (status) =>
  status?.email ||
  status?.account?.email ||
  status?.account?.emailAddress ||
  status?.emailAddress ||
  status?.orgName ||
  '';

const cut = (text, max) => {
  const str = String(text || '');
  return str.length > max ? `${str.slice(0, max - 1)}\u2026` : str;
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
          id: `cc_${Date.now().toString(36)}_${i}`,
          name: c.name,
          args: c.arguments || c.args || c.input || {}
        }))
    };
  } catch {
    return null;
  }
};

// Claude Code's print mode can't take inline image bytes -- same as the
// architecture project's ccTurn, an attached image is written to a temp
// file and pointed at with its own Read tool, enabled just for this turn.
const ccTempDir = () => {
  try {
    const dir = path.join(os.tmpdir(), 'portfolio-web-claude-run');
    mkdirSync(dir, { recursive: true });
    return dir;
  } catch {
    return null;
  }
};

const writeTempImages = (imageDataUrls) => {
  const dir = ccTempDir();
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

// Renders the shared {role, content, toolCalls?, toolCallId?} message
// history into the plain-text <instructions>/<conversation> prompt the CLI
// is told to continue -- the same bespoke tool-calling-over-print-mode
// protocol as the architecture project's ccTurn, since `claude -p` has no
// native tool-use API.
const buildPrompt = (systemPrompt, messages, tools, imagePaths) => {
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
  const imageNote = imagePaths?.length
    ? `\n\n${imagePaths.map((p, i) => `[Attached image ${i + 1}: ${p} (open it with your Read tool)]`).join('\n')}`
    : '';
  return (
    `<instructions>\n${systemPrompt}${toolSpec ? `\n\n${toolSpec}` : ''}\n</instructions>\n\n` +
    `<conversation>\n${lines.join('\n\n')}${imageNote}\n</conversation>\n\nContinue as ASSISTANT.${tools?.length ? ' Reply with only the tool_calls JSON, or with the final answer as plain text.' : ''}`
  );
};

// One agent-loop turn via the CLI, normalized to the same
// {text, toolCalls, finishReason} shape chatCompleteWithTools returns for
// every HTTP-based provider, so the rest of the agent loop needs no
// provider-specific branching beyond this one call site.
export const claudeCliTurn = async ({ model, systemPrompt, messages, tools, bin, signal, imageDataUrls }) => {
  const exe = findClaudeBinary(bin);
  if (!exe) {
    throw new ClaudeCliError(
      'Claude Code was not found on this server. This assistant only works when the app runs locally with Claude Code (or its VS Code extension) installed and signed in.'
    );
  }
  const imagePaths = writeTempImages(imageDataUrls);
  try {
    const prompt = buildPrompt(systemPrompt, messages, tools, imagePaths);
    const args = [
      '-p',
      '--output-format',
      'json',
      ...(imagePaths.length ? ['--tools', 'Read', '--allowedTools', 'Read'] : ['--tools', '']),
      '--model',
      model || 'sonnet',
      '--no-session-persistence',
      '--setting-sources',
      '',
      '--strict-mcp-config'
    ];
    const resultPromise = runClaude(exe, args, prompt, { timeoutMs: 600000 });
    const result = signal
      ? await Promise.race([
          resultPromise,
          new Promise((_, reject) => {
            if (signal.aborted) reject(new ClaudeCliError('Aborted'));
            signal.addEventListener('abort', () => reject(new ClaudeCliError('Aborted')));
          })
        ])
      : await resultPromise;

    const json = lastJson(result.out);
    if (!json)
      throw new ClaudeCliError(cut(result.err || result.out || `Claude Code stopped (exit ${result.code}).`, 400));
    if (json.is_error) {
      const message = String(json.result || json.error || 'Claude Code reported an error.');
      if (/authenticat|log ?in|sign in|credential|expired/i.test(message)) {
        throw new ClaudeCliError(
          `Claude is not signed in on this computer (or the sign-in expired). Sign in via the Claude Code extension or CLI.\n${cut(message, 200)}`
        );
      }
      throw new ClaudeCliError(cut(message, 400));
    }
    const text = String(json.result || '');
    const toolCalls = tools?.length ? extractToolCalls(text) : null;
    if (toolCalls?.calls?.length)
      return { text: toolCalls.pre, toolCalls: toolCalls.calls, finishReason: 'tool_calls' };
    return { text: text.trim(), toolCalls: [], finishReason: json.subtype === 'error_max_turns' ? 'length' : 'stop' };
  } finally {
    cleanupTempFiles(imagePaths);
  }
};
