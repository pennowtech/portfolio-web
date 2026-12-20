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
  const base = String(name || 'book.pdf')
    .replace(/[\\/]+/g, '-')
    .replace(/[^\w.\- ()[\]]+/g, '_')
    .trim();
  return base || 'book.pdf';
};

export const buildBookCloudKey = (bookId, fileName) => `books/${bookId}/${sanitizeCloudFileName(fileName)}`;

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

const signedR2Request = async ({ method, key, extraHeaders = {}, query = {} }) => {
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
  const payloadHash = sha256Hex('');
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
    headers: fetchHeaders
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`R2 ${method} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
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
