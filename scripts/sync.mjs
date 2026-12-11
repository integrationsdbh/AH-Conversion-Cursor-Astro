import { readCachedPage } from '../src/wp/cache.mjs';
import { CONTENT_TYPES, enumerateLinks } from '../src/wp/enumerate.mjs';
import { loadEnv } from '../src/wp/env.mjs';
import { fetchRemotePage } from '../src/wp/remote.mjs';
import { normalizePagePath } from '../src/wp/rewrite.mjs';

loadEnv();

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const typeArg = args.find((arg) => arg.startsWith('--types='));
const types = typeArg ? typeArg.slice('--types='.length).split(',').filter(Boolean) : CONTENT_TYPES;
const concurrency = Math.max(1, Number(process.env.SYNC_CONCURRENCY || 2));

const links = await enumerateLinks(types);
const queue = [...links];
let done = 0;
let skipped = 0;
let failed = 0;

async function worker() {
  while (queue.length) {
    const link = queue.shift();
    const pathname = normalizePagePath(link.split('?')[0]);
    if (!refresh && readCachedPage(pathname)) {
      skipped += 1;
      done += 1;
      continue;
    }
    try {
      const page = await fetchRemotePage(pathname);
      done += 1;
      if (done % 25 === 0 || done === links.length) {
        console.log(`${done}/${links.length} ${page.status} ${pathname} skipped=${skipped} failed=${failed}`);
      }
    } catch (error) {
      failed += 1;
      done += 1;
      console.error(`FAIL ${pathname}: ${error.message}`);
    }
  }
}

console.log(`syncing ${links.length} urls with concurrency ${concurrency}`);
await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(links.length, 1)) }, () => worker()));
console.log(`sync finished total=${links.length} skipped=${skipped} failed=${failed}`);
