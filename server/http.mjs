import { readFile } from 'node:fs/promises';

const MAX_BODY = 24 * 1024;
const assetTypes = {
  '/': 'text/html; charset=utf-8',
  '/index.html': 'text/html; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/ui.js': 'text/javascript; charset=utf-8',
  '/practice.js': 'text/javascript; charset=utf-8',
  '/style.css': 'text/css; charset=utf-8',
  '/practice.css': 'text/css; charset=utf-8',
  '/manifest.webmanifest': 'application/manifest+json; charset=utf-8',
  '/sw.js': 'text/javascript; charset=utf-8',
  '/icons/muse-180.png': 'image/png',
  '/icons/muse-192.png': 'image/png',
  '/icons/muse-512.png': 'image/png',
};

const headers = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function setSecurityHeaders(response) {
  for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
}

export function json(response, status, data) {
  const body = Buffer.from(JSON.stringify(data));
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

export async function staticAsset(request, response, pathname) {
  if (!Object.hasOwn(assetTypes, pathname)) return false;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    throw new HttpError(405, '该资源支持 GET 或 HEAD 请求。');
  }
  const asset = pathname === '/' ? 'index.html' : pathname.slice(1);
  let body;
  try {
    body = await readFile(new URL(`../public/${asset}`, import.meta.url));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
  response.writeHead(200, {
    'Content-Type': assetTypes[pathname],
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
  });
  response.end(request.method === 'HEAD' ? undefined : body);
  return true;
}

export function requestPath(request) {
  if (!request.url.startsWith('/') || request.url.startsWith('//') || request.url.includes('\\')) {
    throw new HttpError(400, '请求路径无效。');
  }
  return request.url.split('?')[0];
}

export function ensureSameOrigin(request, publicOrigin, secureCookie) {
  const origin = request.headers.origin;
  const site = request.headers['sec-fetch-site'];
  if (site === 'cross-site' || site === 'same-site') throw new HttpError(403, '请在 Muse Talk 页面内完成该操作。');
  if (origin) {
    const protocol = secureCookie || request.socket.encrypted ? 'https' : 'http';
    const expected = publicOrigin ?? `${protocol}://${request.headers.host}`;
    if (origin !== expected) throw new HttpError(403, '请在 Muse Talk 页面内完成该操作。');
  }
}

export async function requestJson(request) {
  const type = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    request.resume();
    throw new HttpError(415, '请求需使用 application/json。');
  }
  if (Number(request.headers['content-length']) > MAX_BODY) {
    request.resume();
    throw new HttpError(413, '请求内容过长。');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > MAX_BODY) {
      request.resume();
      throw new HttpError(413, '请求内容过长。');
    }
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
  } catch {
    throw new HttpError(400, '请求内容不是有效的 JSON。');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, '请求内容应为 JSON 对象。');
  return body;
}

export function getCookie(request, key) {
  for (const pair of (request.headers.cookie ?? '').split(';')) {
    const [name, ...value] = pair.trim().split('=');
    if (name === key) return value.join('=');
  }
  return null;
}

export function textField(body, key, name, max, fallback) {
  if (body[key] === undefined && fallback !== undefined) return fallback;
  const input = body[key];
  if (typeof input !== 'string') throw new HttpError(400, `请填写${name}。`);
  if (input.length > max) throw new HttpError(400, `${name}最多 ${max} 个字符。`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input)) throw new HttpError(400, `${name}包含无效字符。`);
  const trimmed = input.trim();
  if (!trimmed && fallback === undefined) throw new HttpError(400, `请填写${name}。`);
  return trimmed || fallback;
}
