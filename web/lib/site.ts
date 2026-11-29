/**
 * Public address of the deployed site.
 *
 * QR codes and the "Preview product passport" link point here, so a phone can
 * open them even when the desk itself is running on localhost during a demo.
 * NEXT_PUBLIC_SITE_URL (set at build time) overrides the default below. With
 * neither set, links stay relative and QR codes use the address the page is
 * being served from.
 */
const DEFAULT_SITE_URL = "https://origin-desk.vercel.app";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");

/** URL on the public site for a site-relative path like `/passport/amb-220`; relative if none is set. */
export function siteUrl(path: string): string {
  return SITE_URL ? new URL(path, `${SITE_URL}/`).toString() : path;
}
