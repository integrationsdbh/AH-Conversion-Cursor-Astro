import { wpHosts, wpOrigin } from './env.mjs';

function variantsFor(host) {
  const bases = [`https://${host}`, `http://${host}`];
  const out = [];
  for (const base of bases) {
    out.push(base);
    out.push(base.replaceAll('/', '\\/'));
    out.push(encodeURIComponent(base));
  }
  return out;
}

/**
 * Point same-site WordPress URLs at this local server.
 * External hosts (GTM, fonts, Jotform, call tracking) stay untouched.
 */
export function rewriteText(input, origin = wpOrigin()) {
  if (!input) return input;
  let out = String(input);
  const hosts = wpHosts();
  for (const host of hosts) {
    for (const variant of variantsFor(host)) {
      if (!variant || !out.includes(variant)) continue;
      out = out.split(variant).join('');
    }
  }
  for (const host of hosts) {
    const protoRel = `//${host}`;
    if (out.includes(protoRel)) out = out.split(protoRel).join('');
  }
  if (origin && out.startsWith(origin)) out = out.slice(origin.length) || '/';
  return out;
}

export function toLocalUrl(location, origin = wpOrigin()) {
  if (!location) return '/';
  const rewritten = rewriteText(location, origin);
  if (!rewritten) return '/';
  if (rewritten.startsWith('/') || /^https?:\/\//i.test(rewritten)) return rewritten;
  if (location.startsWith('/')) return location;
  try {
    const url = new URL(location, origin);
    const hosts = new Set(wpHosts());
    if (hosts.has(url.host)) return `${url.pathname}${url.search}${url.hash}` || '/';
  } catch {
    return location;
  }
  return location;
}

export function normalizePagePath(pathname) {
  let path = pathname || '/';
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the raw pathname
  }
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  if (path.length > 1 && path.endsWith('/')) return path;
  if (path === '/') return '/';
  if (/\.[a-z0-9]{1,8}$/i.test(path)) return path;
  return `${path}/`;
}

const ASSET_EXT = new Set([
  'css', 'js', 'mjs', 'map', 'json', 'xml', 'txt', 'kml', 'ico', 'png', 'jpg', 'jpeg',
  'gif', 'webp', 'svg', 'avif', 'woff', 'woff2', 'ttf', 'eot', 'otf', 'mp4', 'webm',
  'mp3', 'pdf', 'zip', 'gz', 'webmanifest', 'php',
]);

export function isAssetPath(pathname) {
  const clean = pathname.split('?')[0].toLowerCase();
  if (clean.startsWith('/wp-content/') || clean.startsWith('/wp-includes/') || clean.startsWith('/wp-admin/') || clean.startsWith('/wp-json/') || clean.startsWith('/wp-comments-post.php')) {
    return true;
  }
  const ext = clean.includes('.') ? clean.slice(clean.lastIndexOf('.') + 1) : '';
  return ASSET_EXT.has(ext);
}
