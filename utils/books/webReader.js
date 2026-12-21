// Server-side URL reader for the book assistant: pre-reads pasted links (up
// to 3 per turn, mirroring the architecture-doc assistant) and backs the
// `read_url` tool. Runs only from the admin-only ai-chat API route.

const PRIVATE_HOST_PATTERN = /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|0\.0\.0\.0|::1)/i;

const MAX_CHARS = 20000;

export class WebReadError extends Error {}

export const extractUrls = (text, max = 3) => {
  const matches = String(text || '').match(/https?:\/\/[^\s<>"')\]]+/gi) || [];
  return [...new Set(matches)].slice(0, max);
};

const stripHtml = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// Best-effort SSRF guard, appropriate for an admin-only tool: blocks the
// obvious private/loopback literal hosts. It does not resolve DNS, so it is
// not a defence against DNS-rebinding -- only an admin with a provider key
// can reach this at all.
export const readUrl = async (rawUrl) => {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new WebReadError(`"${rawUrl}" is not a valid URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new WebReadError(`"${rawUrl}" must be http(s).`);
  if (PRIVATE_HOST_PATTERN.test(url.hostname)) throw new WebReadError(`"${rawUrl}" points at a private/local address.`);

  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(10000),
    headers: { 'User-Agent': 'SinghBuildsTech-BookAssistant/1.0' }
  });
  if (!response.ok) throw new WebReadError(`${url.hostname} returned HTTP ${response.status}.`);
  const contentType = response.headers.get('content-type') || '';
  const raw = await response.text();
  const text = contentType.includes('html') ? stripHtml(raw) : raw;
  return { url: rawUrl, text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS };
};
