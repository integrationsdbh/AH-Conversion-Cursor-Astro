import https from 'node:https';
import { wpAgent } from './remote.mjs';
import { wpOrigin } from './env.mjs';
import { rewriteText, toLocalUrl } from './rewrite.mjs';

const HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailers', 'upgrade', 'host',
]);

function rewriteSetCookie(cookie) {
  return cookie
    .replace(/;\s*domain=[^;]*/gi, '')
    .replace(/;\s*secure/gi, '');
}

export function proxyToWordPress(req, res, targetPath) {
  const origin = wpOrigin();
  const url = new URL(targetPath, `${origin}/`);
  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (HOP.has(key.toLowerCase())) continue;
    headers[key] = value;
  }
  headers.host = url.host;
  headers['accept-encoding'] = 'identity';

  const preq = https.request(
    {
      protocol: url.protocol,
      hostname: url.hostname,
      port: 443,
      method: req.method,
      path: `${url.pathname}${url.search}`,
      headers,
      agent: wpAgent,
    },
    (pres) => {
      const chunks = [];
      pres.on('data', (chunk) => chunks.push(chunk));
      pres.on('end', () => {
        let body = Buffer.concat(chunks);
        const type = String(pres.headers['content-type'] || '');
        const textual = /text\/|json|javascript|xml|svg|ecmascript/.test(type);
        const outHeaders = {};
        for (const [key, value] of Object.entries(pres.headers)) {
          const lower = key.toLowerCase();
          if (HOP.has(lower) || lower === 'content-length' || lower === 'content-encoding' || lower === 'content-security-policy' || lower === 'transfer-encoding') continue;
          if (lower === 'location') {
            const loc = Array.isArray(value) ? value[0] : value;
            outHeaders.location = toLocalUrl(loc, origin);
            continue;
          }
          if (lower === 'set-cookie') {
            const list = Array.isArray(value) ? value : [value];
            outHeaders['set-cookie'] = list.map(rewriteSetCookie);
            continue;
          }
          outHeaders[key] = value;
        }
        if (textual) {
          const text = rewriteText(body.toString('utf8'), origin);
          body = Buffer.from(text);
        }
        outHeaders['content-length'] = Buffer.byteLength(body);
        res.writeHead(pres.statusCode || 502, outHeaders);
        res.end(body);
      });
    },
  );

  preq.setTimeout(45_000, () => {
    preq.destroy(new Error('WordPress proxy timed out'));
  });
  preq.on('error', (error) => {
    if (res.headersSent) return;
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Proxy error: ${error.message}`);
  });

  if (req.method === 'GET' || req.method === 'HEAD') preq.end();
  else req.pipe(preq);
}
