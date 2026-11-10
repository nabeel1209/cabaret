/** The web player's production origin. */
export const PRODUCTION_ORIGIN = 'https://bitchord.in';

/** The same site at its Cloudflare Pages address (the production branch's deploy). */
const PAGES_ORIGIN = 'https://bitchord-8bw.pages.dev';

/** The Vite dev server, accessed directly or through the fork's HTTPS host. */
const DEV_ORIGINS = ['http://localhost:8011', 'https://music.beel.my.id'];

/**
 * The web app origins this extension serves. Every message is checked against
 * this list, and it becomes externally_connectable (Chromium), the relay's
 * content-script matches (Firefox) and the DNR rules' initiatorDomains.
 *
 * The default list includes bitchord.in and its pages.dev address. It also
 * includes the dev server origins outside store builds (BITCHORD_STORE_BUILD=1).
 * BITCHORD_SITE_ORIGINS (comma-separated) replaces the list. The first origin
 * is the one the popup and homepage_url link to.
 */
export const SITE_ORIGINS: string[] = (
  process.env.BITCHORD_SITE_ORIGINS ??
  [PRODUCTION_ORIGIN, PAGES_ORIGIN, ...(process.env.BITCHORD_STORE_BUILD === '1' ? [] : DEV_ORIGINS)].join(',')
)
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

/**
 * Match patterns can't carry a port, so `http://localhost:8011` becomes
 * `http://localhost/*`. The exact origin, port included, is still enforced at
 * runtime against SITE_ORIGINS.
 */
export function matchPatternsFor(origins: string[]): string[] {
  return [...new Set(origins.map((o) => {
    const url = new URL(o);
    return `${url.protocol}//${url.hostname}/*`;
  }))];
}
