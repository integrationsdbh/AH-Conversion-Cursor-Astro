import http from 'node:http';
import { readCachedPage } from '../src/wp/cache.mjs';
import { loadEnv } from '../src/wp/env.mjs';
import { isAssetPath, normalizePagePath } from '../src/wp/rewrite.mjs';
import { fetchRemotePage } from '../src/wp/remote.mjs';
import { proxyToWordPress } from '../src/wp/proxy.mjs';

loadEnv();

const port = Number(process.env.PORT || 4321);
const inflight = new Map();

async function loadPage(pathname, search) {
  if (search) return fetchRemotePage(pathname, search, { cache: false });
  const cached = readCachedPage(pathname);
  if (cached) return { ...cached, source: 'cache' };
  if (inflight.has(pathname)) return inflight.get(pathname);
  const pending = fetchRemotePage(pathname).finally(() => inflight.delete(pathname));
  inflight.set(pathname, pending);
  return pending;
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const target = `${url.pathname}${url.search}`;

    if (url.pathname === '/__ah/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      proxyToWordPress(req, res, target);
      return;
    }

    if (isAssetPath(url.pathname)) {
      proxyToWordPress(req, res, target);
      return;
    }

    const pathname = normalizePagePath(url.pathname);
    const page = await loadPage(pathname, url.search);

    if (page.raw) {
      res.writeHead(page.status || 200, { 'content-type': page.contentType || 'application/octet-stream', 'x-robots-tag': 'noindex' });
      res.end(req.method === 'HEAD' ? undefined : page.body);
      return;
    }

    if (page.status >= 300 && page.status < 400) {
      res.writeHead(page.status, { location: page.location || '/', 'x-robots-tag': 'noindex' });
      res.end();
      return;
    }

    res.writeHead(page.status || 200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      'x-robots-tag': 'noindex',
      'x-ah-source': page.source || 'cache',
    });
    res.end(req.method === 'HEAD' ? undefined : page.body || '');
    if (page.source === 'wordpress') {
      console.log(`${page.status} ${pathname} from wordpress ${Date.now() - started}ms`);
    }
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Could not read this page from WordPress: ${error.message}`);
    }
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Local Addiction Hotline frontend: http://127.0.0.1:${port}`);
  console.log('Read-only against WordPress. Snapshots are cached in .cache/');
});
