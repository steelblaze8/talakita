/** Settings → About (HANDOFF_v3 §3.2): who made TalaKita, the © line, contact, privacy and positioning notes. */
import { BRAND } from '../../config/brand.ts';
import { CATEGORY_LABEL, SLIP_FOOTER } from '../../copy.ts';
import { copyrightLine } from '../../domain/index.ts';
import { Wordmark } from './Wordmark.tsx';

export function AboutSection() {
  return (
    <section className="card stack" aria-label="About">
      <h2 className="section-title">About</h2>
      <div>
        <p className="about-wordmark brand-name" data-testid="about-wordmark">
          <Wordmark />
        </p>
        <p className="muted">{BRAND.appTagline}</p>
      </div>
      <p className="small">
        Version <span data-testid="about-version">{__APP_VERSION__}</span> · built{' '}
        <span data-testid="about-build-date">{__BUILD_DATE__}</span>
      </p>
      <p>Made by {BRAND.developerName}</p>
      <p data-testid="copyright">{copyrightLine(BRAND.copyrightHolder, BRAND.copyrightStartYear, new Date())}</p>

      <ul className="stack about-links" aria-label="Contact">
        <li>
          Email: <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>
        </li>
        {BRAND.website && (
          <li>
            Website: <a href={BRAND.website} target="_blank" rel="noopener noreferrer">{BRAND.website}</a>
          </li>
        )}
        {BRAND.facebook && (
          <li>
            Facebook: <a href={BRAND.facebook} target="_blank" rel="noopener noreferrer">{BRAND.facebook}</a>
          </li>
        )}
      </ul>

      <div className="stack" role="note" aria-label="Privacy">
        <h3 className="section-title">Your data</h3>
        <p className="small">
          Your sales are stored on this phone only. Senior/PWD names and ID numbers stay on this phone. Backups are
          files you control: you choose where they go and who gets them. Customer names you type for pay-later
          orders (like “Ate Joy”) are stored with the order, and with cloud sync on they are shared with your
          store’s phones.
        </p>
      </div>
      <div className="stack" role="note" aria-label="What TalaKita is">
        <h3 className="section-title">What {BRAND.appName} is</h3>
        <p className="small">
          {BRAND.appName} is a {CATEGORY_LABEL} to help you keep track of your sales. It is not BIR-accredited.
          Every order slip says: “{SLIP_FOOTER}”
        </p>
      </div>
    </section>
  );
}
