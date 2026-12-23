import { PHASE_2_ROUTES } from './phase2Routes.mjs';
import { canonicalUrl } from './canonicalUrls.mjs';

// Pages that are a person's own session status, not something to find in a search: they carry
// noindex and stay out of the sitemap, so the sitemap never lists a page that tells crawlers to skip it.
export const NOINDEX_ROUTES = new Set(['/thank-you']);

export function sitemapRoutes() {
  return PHASE_2_ROUTES.filter((route) => !NOINDEX_ROUTES.has(route));
}

// canonicalUrl gives the trailing-slash form, which is the address that answers 200; the bare
// /<route> is a 301 to it.
export function sitemapXml() {
  const entries = sitemapRoutes().map((route) => `  <url><loc>${canonicalUrl(route)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}
