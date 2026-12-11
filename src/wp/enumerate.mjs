import { wpOrigin } from './env.mjs';
import { fetchJson } from './remote.mjs';
import { normalizePagePath } from './rewrite.mjs';

export const CONTENT_TYPES = ['pages', 'posts', 'facility', 'authors', 'activitie', 'mfacility', 'support-group'];

export async function enumerateLinks(types = CONTENT_TYPES) {
  const origin = wpOrigin();
  const links = new Set(['/']);
  for (const type of types) {
    let page = 1;
    let totalPages = 1;
    do {
      const url = `${origin}/wp-json/wp/v2/${type}?per_page=100&page=${page}&_fields=link&status=publish`;
      let payload;
      try {
        payload = await fetchJson(url);
      } catch (error) {
        if (error.status === 400 && page > 1) break;
        console.error(`enumerate ${type} page ${page}: ${error.message}`);
        break;
      }
      totalPages = payload.totalPages || 1;
      for (const item of payload.data) {
        if (!item?.link) continue;
        try {
          const parsed = new URL(item.link);
          if (parsed.host.replace(/^www\./, '') !== new URL(origin).host.replace(/^www\./, '')) continue;
          links.add(`${normalizePagePath(parsed.pathname)}${parsed.search}`);
        } catch {
          // skip malformed
        }
      }
      console.log(`listed ${type} ${page}/${totalPages} (${links.size} urls)`);
      page += 1;
    } while (page <= totalPages);
  }
  return [...links];
}
