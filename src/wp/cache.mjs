import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { normalizePagePath } from './rewrite.mjs';

const ROOT = path.join(process.cwd(), '.cache', 'html');
const PRERENDER_MAX_BYTES = 400_000;

function filesFor(pathname) {
  const key = normalizePagePath(pathname);
  const hash = createHash('sha1').update(key).digest('hex');
  const dir = path.join(ROOT, hash.slice(0, 2));
  return {
    key,
    dir,
    gz: path.join(dir, `${hash}.html.gz`),
    meta: path.join(dir, `${hash}.meta.json`),
  };
}

export function readCachedPage(pathname) {
  const { meta, gz, key } = filesFor(pathname);
  if (!fs.existsSync(meta)) return null;
  const info = JSON.parse(fs.readFileSync(meta, 'utf8'));
  if (info.status >= 300 && info.status < 400) {
    return { path: key, status: info.status, location: info.location || '/', body: null, prerender: false };
  }
  if (!fs.existsSync(gz)) return null;
  const body = gunzipSync(fs.readFileSync(gz)).toString('utf8');
  return {
    path: key,
    status: info.status || 200,
    location: info.location || null,
    body,
    prerender: Boolean(info.prerender),
  };
}

export function writeCachedPage({ pathname, status, body, location }) {
  const file = filesFor(pathname);
  fs.mkdirSync(file.dir, { recursive: true });
  const bytes = body ? Buffer.byteLength(body) : 0;
  const prerender = status === 200 && bytes > 0 && bytes <= PRERENDER_MAX_BYTES;
  if (body) fs.writeFileSync(file.gz, gzipSync(Buffer.from(body)));
  const info = {
    path: file.key,
    status,
    location: location || null,
    prerender,
    bytes,
    fetchedAt: new Date().toISOString(),
  };
  fs.writeFileSync(file.meta, JSON.stringify(info));
  return info;
}

export function listPrerenderPages() {
  if (!fs.existsSync(ROOT)) return [];
  const pages = [];
  for (const dirent of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const dir = path.join(ROOT, dirent.name);
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.meta.json')) continue;
      try {
        const info = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        if (info.prerender && info.status === 200 && info.path) pages.push(info);
      } catch {
        // ignore a torn write
      }
    }
  }
  pages.sort((a, b) => a.path.localeCompare(b.path));
  return pages;
}
