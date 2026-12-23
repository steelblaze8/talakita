# Changelog

What changes for sellers in each version. The version shows in Settings → App.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions: [SemVer](https://semver.org/).

## [0.5.0] - 2026-12-23

Also new since 0.4.0 and already live: two businesses with their own menus, Pay later and the Unpaid tab, slip printing, cloud sync, and late entries.

### Added
- **GCash and Maya**: choose how an order was paid. Cash is still the default. Close day counts only the cash, and Reports shows how much came in each way.
- **Notes** on an item ("no egg") or on the whole order ("deliver at 3"). They show on the order slip and when printed.
- **Reports by week, month or your own dates**, with a comparison to the period before, a small chart, and **Best sellers**.
- **Search in History** by customer, item, note, amount or order number, with filters for business, Unpaid, Voided and GCash/Maya.
- **Search in Products**, and a filter by business.

### Changed
- **Grumpy's is now black**, and the whole app takes the colour of the business you're in.
- A shorter top on the order screen, icons in the bottom bar, category colours, simpler prices on the tiles, and more items on screen in Review.

## [0.4.0] - 2026-11-29

### Added
- **Settings → About**: who makes TalaKita, the version and build date, the © line, a contact email, how your data is kept (on this phone; Senior/PWD details never leave it; backups are files you control), and a reminder that TalaKita is a Sales Tracker, not an official receipt/invoice system.
- Order slips now say who made the app in small print, just above "This is not an official receipt/invoice."
- The first setup screen shows who made the app, under the TalaKita name.

### Changed
- **Repeat last is now a − / + stepper** for the item you added last, showing its name and quantity (`[ − ] Pancit ×2 [ + ]`). **+** adds one more of exactly that item (same options, same Senior/PWD marking); **−** takes one off. Taking off the last one removes the item, shows **Undo** for about 5 seconds, and moves the stepper to the item added before it.
- The tagline is now "Sales Tracker for small food sellers. I-tala ang kita." on the setup screen and when installing the app.

## [0.3.1] - 2026-11-29

### Added
- New phones start setup with **Our menu** preselected (Piña Colada, Hibiscus, Lemon with Plain/Flavored, Cheese & Beef Quesadilla, Pita Wrap) at the real prices. Untick or change anything, or choose Start blank. It's added only once, on a phone with no products. *(Interim, until the template picker replaces it.)*

## [0.3.0] - 2026-11-29

### Added
- **Product options**: sizes, flavors and add-ons. Tap a drink to choose, long-press to add it with the usual options, or use **Repeat last** for the same order again. Prices add up automatically, and the Senior/PWD discount covers the whole line.
- **Option editor** in Products, showing the resulting price range ("₱89.00 – ₱129.00"). Options can be hidden but never deleted, so past orders keep their names.
- **Sales by option** in Reports, and an `options` column in the Sales CSV.
- **Starter menus** during setup and in Products → **Add from template**: Milktea shop and Carinderia. Untick what you don't sell and fix prices. Items you don't change are marked **Check price** until you confirm them.
- **Import from CSV** (name, category, price) with a preview showing bad rows, a choice for duplicates (Skip or Update price), and a sample file.
- **Close day**: count the cash (total or bills and coins) against this phone's sales, see Over/Short/Balanced, and re-close if sales change afterwards. Each phone's close appears in the daily report, with an "All phones" line. Includes a reminder after 8 PM and a day-closes CSV.

### Changed
- Order slips, history and the Senior/PWD log show the full item name with options.
- The Sales CSV has a new `options` column after `product`.
- Backups now include day closes. Older backups still import and are upgraded automatically.

### Note
- All sales count as cash for the day close until payment types are added.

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
