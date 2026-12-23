import { createHmac, createHash } from 'node:crypto';

const getR2Config = () => {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.R2_BUCKET || '').trim();
  return { accountId, accessKeyId, secretAccessKey, bucket };
};

export const isR2Configured = () => {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();
  return Boolean(accountId && accessKeyId && secretAccessKey && bucket);
};

const sha256Hex = (value) => createHash('sha256').update(value).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

const encodeRfc3986 = (str) =>
  encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const encodePath = (key) =>
  String(key || '')
    .split('/')
    .map(encodeRfc3986)
    .join('/');

const formatAmzDates = (date = new Date()) => {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
};

const signingKey = (secretAccessKey, dateStamp, region = 'auto', service = 's3') => {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
};

export const sanitizeCloudFileName = (name) => {
  // Letters of any language (Gefühle, Ærø) and commas stay; slashes and other symbols don't.
  const base = String(name || 'book.pdf')
    .normalize('NFC')
    .replace(/[\\/]+/g, '-')
    .replace(/[^\p{L}\p{N}\p{M}_.,\- ()[\]]+/gu, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  return base || 'book.pdf';
};

// Book files live directly under books/, named after the file. When that name is taken (another book's
// file, or anything else already in the bucket) the next free "Name (2).epub" is used: see chooseCloudKey
// in cloudDuplicates.js. Older uploads may still sit in books/<bookId>/ folders; both forms are read.
export const buildBookCloudKey = (fileName, copy = 1) => {
  const clean = sanitizeCloudFileName(fileName);
  if (copy <= 1) return `books/${clean}`;
  const dot = clean.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ''];
  return `books/${stem} (${copy})${ext}`;
};

/** A book file key this app writes: books/<name> (or the older books/<bookId>/<name>). */
export const isBookCloudKey = (key) =>
  typeof key === 'string' && /^books\/(?:[A-Za-z0-9_-]+\/)?[^/\\]+$/.test(key) && !key.includes('..');

export const cloudFileNameOf = (key) =>
  String(key || '')
    .split('/')
    .pop();

// The Codespaces upload relay (transfer.js) only writes the key the upload was signed for: the presign
// step hands out a short-lived token for exactly that book and key.
export const signTransfer = ({ bookId, key, expiresAt = Date.now() + 10 * 60_000 }) => {
  const { secretAccessKey } = getR2Config();
  const sig = createHmac('sha256', secretAccessKey).update(`${bookId}\n${key}\n${expiresAt}`).digest('hex');
  return `${expiresAt}.${sig}`;
};
export const verifyTransfer = ({ bookId, key, token }) => {
  const [expiresAt, sig] = String(token || '').split('.');
  if (!sig || !(Number(expiresAt) > Date.now())) return false;
  return signTransfer({ bookId, key, expiresAt: Number(expiresAt) }) === `${expiresAt}.${sig}`;
};

/**
 * Generates an AWS SigV4 presigned URL for direct browser PUT/GET against Cloudflare R2.
 */
export const createPresignedR2Url = ({ method = 'GET', key, expiresIn = 120, contentType = '' }) => {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error(
      'Cloudflare R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET.'
    );
  }

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeRfc3986(bucket)}/${encodePath(key)}`;
  const { amzDate, dateStamp } = formatAmzDates();
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const signedHeaders = contentType && method === 'PUT' ? 'content-type;host' : 'host';
  const canonicalHeaders =
    contentType && method === 'PUT' ? `content-type:${contentType}\nhost:${host}\n` : `host:${host}\n`;

  const queryParams = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresIn)],
    ['X-Amz-SignedHeaders', signedHeaders]
  ]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalRequest = [
    method,
    canonicalUri,
    queryParams,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD'
  ].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const signature = createHmac('sha256', signingKey(secretAccessKey, dateStamp)).update(stringToSign).digest('hex');

  return `https://${host}${canonicalUri}?${queryParams}&X-Amz-Signature=${signature}`;
};

const signedR2Request = async ({ method, key, extraHeaders = {}, query = {}, body = undefined }) => {
  const { accountId, accessKeyId, secretAccessKey, bucket } = getR2Config();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('Cloudflare R2 is not configured.');
  }

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = key ? `/${encodeRfc3986(bucket)}/${encodePath(key)}` : `/${encodeRfc3986(bucket)}`;
  const canonicalQuery = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => [encodeRfc3986(k), encodeRfc3986(String(v))])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const { amzDate, dateStamp } = formatAmzDates();
  const payloadHash = body ? sha256Hex(body) : sha256Hex('');
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const allHeaders = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...Object.fromEntries(Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), String(v).trim()]))
  };

  const sortedKeys = Object.keys(allHeaders).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${allHeaders[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join(
    '\n'
  );
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const signature = createHmac('sha256', signingKey(secretAccessKey, dateStamp)).update(stringToSign).digest('hex');

  const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const fetchHeaders = { ...allHeaders, Authorization: authHeader };
  delete fetchHeaders.host;

  const res = await fetch(`https://${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`, {
    method,
    headers: fetchHeaders,
    ...(body !== undefined ? { body } : {})
  });
  if (!res.ok) {
    const resBody = await res.text().catch(() => '');
    throw new Error(`R2 ${method} failed (${res.status}): ${resBody.slice(0, 200)}`);
  }
  return res;
};

/** Upload raw bytes to Cloudflare R2 under the given key. */
export const putR2Object = async ({ key, body, contentType = 'application/octet-stream', cacheControl = '' } = {}) => {
  if (typeof key !== 'string' || !key.trim()) throw new Error('putR2Object needs an object key.');
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body || []);
  const extraHeaders = {
    'content-type': contentType,
    'content-length': String(buffer.length)
  };
  if (cacheControl) extraHeaders['cache-control'] = cacheControl;
  await signedR2Request({ method: 'PUT', key, extraHeaders, body: buffer });
  return { key, size: buffer.length };
};

/** Fetch raw bytes + metadata for an object in Cloudflare R2, or null on 404. */
export const getR2Object = async (key) => {
  if (typeof key !== 'string' || !key.trim()) throw new Error('getR2Object needs an object key.');
  try {
    const res = await signedR2Request({ method: 'GET', key });
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    return {
      buffer,
      contentType: res.headers.get('content-type') || 'application/octet-stream',
      contentLength: buffer.length,
      etag: res.headers.get('etag') || ''
    };
  } catch (error) {
    if (/\(404\)/.test(error.message)) return null;
    throw error;
  }
};

export const renameR2Object = async ({ sourceKey, destKey }) => {
  if (sourceKey === destKey) return;
  const { bucket } = getR2Config();
  await signedR2Request({
    method: 'PUT',
    key: destKey,
    extraHeaders: { 'x-amz-copy-source': `/${encodeRfc3986(bucket)}/${encodePath(sourceKey)}` }
  });
  await signedR2Request({ method: 'DELETE', key: sourceKey });
};

/** True when the bucket has an object under exactly this key. */
export const r2ObjectExists = async (key) => {
  try {
    await signedR2Request({ method: 'HEAD', key });
    return true;
  } catch (error) {
    if (/\(404\)/.test(error.message)) return false;
    throw error;
  }
};

export const deleteR2Object = async ({ key } = {}) => {
  // Without a key the request would target the bucket itself.
  if (typeof key !== 'string' || !key.trim()) throw new Error('deleteR2Object needs an object key.');
  await signedR2Request({ method: 'DELETE', key });
};

const xmlText = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const unescapeXml = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Every object under a prefix: [{ key, size, lastModified }] (ListObjectsV2, 1000 per page). */
export const listR2Objects = async ({ prefix = '' } = {}) => {
  const objects = [];
  let token = '';
  for (let page = 0; page < 50; page++) {
    const res = await signedR2Request({
      method: 'GET',
      key: '',
      query: { 'list-type': '2', prefix, 'continuation-token': token }
    });
    const xml = await res.text();
    for (const block of xmlText(xml, 'Contents'))
      objects.push({
        key: unescapeXml(xmlText(block, 'Key')[0] || ''),
        size: Number(xmlText(block, 'Size')[0] || 0),
        lastModified: xmlText(block, 'LastModified')[0] || ''
      });
    token = unescapeXml(xmlText(xml, 'NextContinuationToken')[0] || '');
    if (!token) break;
  }
  return objects;
};

export const isCodespaceTransferEnabled = () =>
  process.env.NODE_ENV === 'development' && Boolean(process.env.CODESPACE_NAME);
