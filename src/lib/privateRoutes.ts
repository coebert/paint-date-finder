/**
 * Routes that only make sense for a signed-in person or an admin.
 * They are kept out of the sitemap and always emit `noindex,follow`
 * (signed out and while loading too). They are deliberately NOT blocked in
 * robots.txt: a crawler must be able to fetch the page to see the noindex.
 */
export const PRIVATE_ROUTE_PATHS = ['/account', '/alerts', '/reset-password', '/submissions'] as const;
export const PRIVATE_ROUTE_PREFIXES = ['/admin'] as const;
export const PRIVATE_ROBOTS = 'noindex,follow';

export function isPrivatePath(pathname: string): boolean {
  const p = (pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/').toLowerCase();
  if ((PRIVATE_ROUTE_PATHS as readonly string[]).includes(p)) return true;
  return PRIVATE_ROUTE_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}
