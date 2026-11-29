# Changelog

What changes for sellers in each version. The version shows in Settings → App.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions: [SemVer](https://semver.org/).

## [0.2.0] - 2026-11-29

### Fixed
- Reports no longer risk crashing for busy sellers: year-to-date totals used to fail after roughly 65,000 orders in a year on iPhone.
- If the phone's storage can't be opened (private browsing, blocked site data, phone full), or a screen hits an error, the app now explains what happened and offers Reload and Back up now instead of a blank screen.
- Restoring a backup during setup is now all-or-nothing: if anything fails, nothing is half-restored.

### Security
- CSV exports neutralise text that spreadsheets would run as a formula (for example a product named `=HYPERLINK(...)`).
- Backup and menu files whose totals don't add up (net ≠ gross − discount, items not matching the order) are refused as damaged instead of changing the tax estimate.
- The app now declares a Content-Security-Policy.

## [0.1.0] - 2026-11-29

First release: quick sales with Senior/PWD discounts, order slips, history and voids, daily and quarterly reports with a tax estimate, backup / restore / merge between two phones, CSV exports, and offline install.
