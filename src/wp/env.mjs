import fs from 'node:fs';
import path from 'node:path';

let loaded = false;

export function loadEnv(cwd = process.cwd()) {
  if (loaded) return;
  loaded = true;
  const file = path.join(cwd, '.env');
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === '') process.env[key] = value;
  }
}

export function wpOrigin() {
  loadEnv();
  return (process.env.WP_ORIGIN || 'https://addictionhotline.com').replace(/\/$/, '');
}

export function wpHosts() {
  const origin = wpOrigin();
  const host = new URL(origin).host;
  const bare = host.replace(/^www\./, '');
  return [...new Set([host, bare, `www.${bare}`])];
}
