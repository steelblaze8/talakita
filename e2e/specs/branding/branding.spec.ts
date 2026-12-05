/** Branding and attribution (HANDOFF_v3 §3). Expected text comes from src/config/brand.ts, so a rename stays a one-file change. */
import { readFileSync } from 'node:fs';
import { expect, test } from '../../fixtures/index.ts';
import { BRAND, POWERED_BY } from '../../../src/config/brand.ts';
import { CATEGORY_LABEL, SLIP_FOOTER } from '../../../src/copy.ts';
import { copyrightLine } from '../../../src/domain/index.ts';

const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string };

test.describe('branding', () => {
  test('[F6-07] Settings → About shows the maker, the © line, contact, privacy and positioning notes', { tag: '@regression' }, async ({ seedApp, app, page }) => {
    await seedApp();
    await app.settings.open();
    const about = app.settings.about;
    await expect(about.wordmark).toHaveText(`${BRAND.appName}™`);
    await expect(about.text(BRAND.appTagline)).toBeVisible();
    await expect(about.version).toHaveText(pkg.version);
    await expect(about.buildDate).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
    await expect(about.text(`Made by ${BRAND.developerName}`)).toBeVisible();
    await expect(about.copyright).toHaveText(copyrightLine(BRAND.copyrightHolder, BRAND.copyrightStartYear, new Date()));
    await expect(about.emailLink).toHaveAttribute('href', `mailto:${BRAND.contactEmail}`);
    await expect(about.emailLink).toHaveText(BRAND.contactEmail);
    // Website and Facebook show only when set in brand.ts.
    await expect(about.websiteLink).toHaveCount(BRAND.website ? 1 : 0);
    await expect(about.facebookLink).toHaveCount(BRAND.facebook ? 1 : 0);
    await expect(about.contactLinks).toHaveCount(1 + (BRAND.website ? 1 : 0) + (BRAND.facebook ? 1 : 0));
    await expect(about.privacyNote).toContainText('stored on this phone');
    await expect(about.privacyNote).toContainText('Senior/PWD names and ID numbers stay on this phone');
    await expect(about.privacyNote).toContainText('Backups are files you control');
    // specs/v4 F6-07: customer names are stored and, with sync, shared.
    await expect(about.privacyNote).toContainText('Customer names you type for pay-later orders');
    await expect(about.privacyNote).toContainText('shared with your store’s phones');
    await expect(about.positioningNote).toContainText(CATEGORY_LABEL);
    await expect(about.positioningNote).toContainText(SLIP_FOOTER);
    await expect(page).toHaveNoBannedWords();
  });

  test('the order slip says "Powered by" above the not-an-official-receipt line', { tag: '@regression' }, async ({ seedApp, app }) => {
    await seedApp();
    await app.recordSale(['Pancit'], { stayOnSlip: true });
    await expect(app.slip.poweredBy).toHaveText(POWERED_BY);
    await expect(app.slip.footer).toHaveText(SLIP_FOOTER);
    const powered = await app.slip.poweredBy.boundingBox();
    const footer = await app.slip.footer.boundingBox();
    expect(powered!.y + powered!.height).toBeLessThanOrEqual(footer!.y);
  });

  test('the first-run screen says who made it', { tag: '@regression' }, async ({ app }) => {
    await app.onboarding.open();
    await expect(app.onboarding.brandHeading).toHaveText(`${BRAND.appName}™`);
    await expect(app.onboarding.byline).toHaveText(`by ${BRAND.developerName}`);
    await expect(app.onboarding.categoryLabel).toHaveText(BRAND.appTagline);
  });

  test('the web app manifest and meta tags carry the brand', { tag: '@regression' }, async ({ app, page, request }) => {
    await app.shell.open();
    const manifest = (await (await request.get(await app.shell.manifestUrl())).json()) as { name: string; short_name: string; description: string };
    expect(manifest).toMatchObject({ name: `${BRAND.appName}: ${CATEGORY_LABEL}`, short_name: BRAND.appName, description: BRAND.appTagline });
    await expect(page).toHaveTitle(BRAND.appName);
    expect(await app.shell.meta('description')).toBe(BRAND.appTagline);
    expect(await app.shell.meta('author')).toBe(BRAND.developerName);
    expect(await app.shell.meta('application-name')).toBe(BRAND.appName);
    expect(await app.shell.meta('apple-mobile-web-app-title')).toBe(BRAND.appName);
  });
});
