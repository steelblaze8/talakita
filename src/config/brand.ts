/**
 * Branding and attribution (HANDOFF_v3 §3). The ONLY place the developer's
 * name and contact details are written: the About section, order slip,
 * first-run screen, web app manifest and index.html meta tags all read from
 * here (tests/brand-guard.test.ts enforces it). The app name and the
 * developer are separate fields, so renaming one never touches the other.
 */
export const BRAND = {
  appName: 'TalaKita',
  appTagline: 'Sales Tracker for small food sellers. I-tala ang kita.',
  developerName: 'Steelblaze Solutions',
  copyrightHolder: 'Steelblaze Solutions',
  copyrightStartYear: 2026,
  contactEmail: 'jgg.projectbuilds@gmail.com',
  website: '', // empty = hidden
  facebook: '', // empty = hidden
} as const;

/** The attribution line on every order slip. */
export const POWERED_BY = `Powered by ${BRAND.appName} · ${BRAND.developerName}`;
