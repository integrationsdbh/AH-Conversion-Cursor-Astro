import fs from 'node:fs';
import { defineConfig } from 'astro/config';

let redirects = {};
try {
  redirects = JSON.parse(fs.readFileSync(new URL('./src/data/redirects.json', import.meta.url), 'utf8'));
} catch {
  redirects = {};
}

export default defineConfig({
  site: 'https://addictionhotline.com',
  trailingSlash: 'always',
  output: 'static',
  redirects,
  build: {
    format: 'directory',
    compressHTML: false,
  },
});
