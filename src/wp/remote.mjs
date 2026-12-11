import https from 'node:https';
import { wpOrigin } from './env.mjs';
import { normalizePagePath, rewriteText, toLocalUrl } from './rewrite.mjs';
import { writeCachedPage } from './cache.mjs';

export const browserHeaders = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
};

export const wpAgent = new https.Agent({ keepAlive: true, maxSockets: 8 });

/**
 * Public visitor fetch only. Never sends the WordPress application password.
 * An authenticated fetch would render the admin bar and would not match the live site.
 */
export async function fetchRemotePage(pathname, search = '', { cache = !search } = {}) {
  const origin = wpOrigin();
  const path = normalizePagePath(pathname);
  const url = `${origin}${path}${search || ''}`;
  const res = await fetch(url, {
    redirect: 'manual',
    headers: browserHeaders,
    signal: AbortSignal.timeout(45_000),
  });

  if (res.status >= 300 && res.status < 400) {
    const location = toLocalUrl(res.headers.get('location') || '/', origin);
    const info = cache
      ? writeCachedPage({ pathname: path, status: res.status, location })
      : { path, status: res.status, location, prerender: false };
    return { ...info, source: 'wordpress' };
  }

  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html') && !type.includes('application/xhtml')) {
    return {
      path,
      status: res.status,
      contentType: type || 'application/octet-stream',
      body: buf,
      raw: true,
      source: 'wordpress',
    };
  }

  const html = rewriteText(buf.toString('utf8'), origin);
  const info = cache
    ? writeCachedPage({ pathname: path, status: res.status, body: html })
    : { path, status: res.status, body: html, prerender: false };
  return { ...info, body: html, source: 'wordpress' };
}

export async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { ...browserHeaders, accept: 'application/json' },
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const err = new Error(`GET ${url} failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  const totalPages = Number(res.headers.get('x-wp-totalpages') || '1');
  const data = await res.json();
  return { data, totalPages };
}
