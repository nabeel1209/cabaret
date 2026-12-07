/** The web player's production origin. */
export const PRODUCTION_ORIGIN = 'https://music.beel.my.id';

/** Origins older versions of the extension already supported. */
const UPSTREAM_ORIGINS = ['https://bitchord.in', 'https://bitchord-8bw.pages.dev'];

const DEV_ORIGIN = 'http://localhost:8011';

/**
 * The web app origins this extension serves. Every message is checked against
 * this list, and it becomes externally_connectable (Chromium), the relay's
 * content-script matches (Firefox) and the DNR rules' initiatorDomains.
 *
 * The list includes Cabaret and the upstream web addresses by default. It also
 * includes the dev server outside store builds (BITCHORD_STORE_BUILD=1).
 * BITCHORD_SITE_ORIGINS (comma-separated) replaces the list. The first origin
 * is the one the popup and homepage_url link to.
 */
export const SITE_ORIGINS: string[] = (
  process.env.BITCHORD_SITE_ORIGINS ??
  [PRODUCTION_ORIGIN, ...UPSTREAM_ORIGINS, ...(process.env.BITCHORD_STORE_BUILD === '1' ? [] : [DEV_ORIGIN])].join(',')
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
