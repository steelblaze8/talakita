# F8 — Bluetooth order slip printing

Prints **customer order slips** on a small Bluetooth thermal printer from the phone.

**Owner decisions**
- Phone: **Android + Chrome** only. iPhone isn't supported (Safari has no Web Bluetooth).
- Printer: **GOOJPRT PT-210** (58mm, ESC/POS).
- Auto-print default: **Off**.
- Copies: **customer slip only** (no kitchen copy).

## Hardware spike (T8.0)
PT-210 units ship with Bluetooth 2.0 (classic only) or 4.0 (BLE), and Web Bluetooth works only with BLE. Before any UI work, a hidden dev page (`/#/dev/printer`, never in the live build) checks the owner's unit. It checks connecting, the writable characteristic, chunk size, a 40-line slip, the ₱ and ñ characters, bold and double height, and reconnecting after a restart. Findings go to `docs/DECISIONS.md`. If the unit is classic-only, work stops and the owner chooses between a BLE-capable 58mm ESC/POS printer and a later native wrapper (out of scope).

## Requirements

### Connection
- **F8-01 MUST** Settings → **Printer**: **Connect printer** (opens Chrome's device chooser), shows the connected printer's name, **Test print**, **Forget printer**.
- **F8-02 MUST** The app remembers the chosen printer. On launch it tries to reconnect silently (if `getDevices()` is supported). If that isn't possible, printing shows a **Reconnect printer** button (one tap, the user gesture Web Bluetooth needs).
- **F8-03 MUST** On browsers without Web Bluetooth (e.g. iPhone), the Printer section shows "Printing needs Chrome on Android" and all print buttons are hidden.
- **F8-04 MUST** Connection status is visible in Settings and in the print button state (connected / not connected / printing / error).

### When slips print
- **F8-05 MUST** Setting **Print after saving an order**: Off (**default**) / Ask / Always. **Ask:** the save confirmation shows a large **Print slip** button. **Always:** prints automatically after saving.
- **F8-06 MUST** Every slip view (from History, Unpaid, and the save confirmation link) has a **Print** button, whatever the setting.
- ~~F8-07~~ *Withdrawn (owner, 2026-12-09):* a reprint looks exactly like the first print; there is no REPRINT line. `printCount` is still kept (F8-11).
- **F8-08 MUST** After **Mark paid** or **Pay all**, if the setting is Ask or Always, offer/print the updated slip: no UNPAID box, plus cash and change if recorded (there is no PAID line, owner 2026-12-09). For Pay all, one slip per order (or a single combined slip if simpler: [Claude Code: choose], noted in DECISIONS).

### Never block, never lose
- **F8-09 MUST** Saving an order, marking paid and voiding **never wait for the printer**.
- **F8-10 MUST** If the printer isn't connected or a print fails, the slip is **queued** (local print status "queued", D77) and a badge shows "N slips waiting". Closing Chrome's chooser after a tap queues nothing (the seller said "not now"). The queue prints in order when the printer reconnects, or with **Print waiting slips**. Each queued slip can be removed from the queue.
- **F8-11 MUST** After a successful send, the local print status is "printed" and `printedAt` / `printCount` are updated. Print status is **local-only** (not synced): printing is per phone. It lives in this phone's print book, not in `Order.printStatus`, which stays `'none'` (D77).
- **F8-12 MUST** Voiding an order removes it from the print queue.

### Slip layout (58mm, 32 characters per line, font A)
- **F8-13 MUST** Content, in order: (1) business full name, bold, centred; (2) "ORDER SLIP" centred; (3) date and time (Manila) and the short order number (last 6 of the id, uppercase); (4) customer label, only if the order has one (it is optional); (5) divider; (6) each line `qty x name` wrapped to width, options on the next line indented, line total right-aligned; (7) divider, Subtotal, Senior/PWD discount (if any), **TOTAL** (bold, double height); (8) for an unpaid order, **UNPAID** (bold, double height, inverted); for a paid one, cash and change if recorded (no PAID line); (9) "This is not an official receipt/invoice." (`SLIP_FOOTER`), centred: it takes two lines at 32 columns; (10) feed 3 lines (the PT-210 has no cutter). The printed slip has **no** "Powered by" line (owner, 2026-12-09).
- **F8-14 MUST** Wrapping and right alignment are done in a pure domain function `renderSlipText(order, items, business, opts) → string[]` (32-column lines), unit tested. A separate encoder turns lines plus style markers into ESC/POS bytes.
- **F8-15 MUST** Characters the printer can't print go through a fallback table (₱ → "P", accented letters → plain, so "Piña" → "Pina"), based on the spike results (D73). Only printable ASCII is ever sent as text: the PT-210 starts in Chinese double-byte mode, where any byte ≥ 0x80 swallows the next one.
- **F8-16 SHOULD** The Senior/PWD beneficiary's name and ID are **not** printed on the customer slip.
- **F8-20 MUST** *(owner, 2026-12-09)* Each business can have a **slip logo** (Settings → Printer → Slip logo: Add / Change / Remove, with a preview exactly as it prints). When it has one, the logo prints at the top of its slips **in place of the business name** (item 1 of F8-13); a business without one keeps its name. The picture is trimmed of white margins, scaled to fit 224 × 224 dots (about 28mm, the owner's choice after printing 48mm and 32mm, D80), made black and white, centred on the 384-dot paper and sent as ESC/POS raster (`GS v 0`) in bands of 24 rows (D78). The logo is **saved with the business**: synced to the store's phones and kept in backups, so every phone prints the same slip (owner, D80).

### Tests
- **F8-17 MUST** Unit: `renderSlipText` for a simple order, an order with options, long names (wrapping), discount, unpaid, reprint, and the 32-column limit never exceeded; ESC/POS encoder byte sequences; chunking; character fallback.
- **F8-18 MUST** E2E with a **FakePrinter** (a mocked `navigator.bluetooth` injected by an init script, recording the bytes written): connect flow, Off/Ask/Always, Print from History, a second print counted but identical, queue while disconnected then flush on reconnect, saving never blocked by a hanging printer, and the iPhone project shows "Printing needs Chrome on Android".
- **F8-19 MUST** Manual checklist `docs/F8_manual_test.md` for the owner with the real PT-210: pairing, test print, paid slip, unpaid slip, reprint, queue while the printer is off, battery-low behaviour, ₱ and ñ.

## Design notes
- `src/print/`: `PrinterAdapter` interface (`connect`, `reconnect`, `isConnected`, `write(bytes)`, `forget`); `WebBluetoothPrinter` (the only app file that touches `navigator.bluetooth`; the T8.0 dev page is throwaway and is removed in T8.3); `FakePrinter` for tests; `escpos.ts` encoder; `printQueue.ts`.
- Domain: `src/domain/slip.ts` (`renderSlipText`, character fallback).
- Schema: no change. The queue and print records (`printedAt`, `printCount`, local status) are this phone's print book in `localStorage` (`talakita.printBook`), like the remembered printer; never synced, not in backups. `Order.printStatus` stays `'none'` (D77).
- Page objects (E7): `PrinterSettingsPage`; `PrintButton` and `WaitingSlips` components.

## Notes (Claude Code)
- **T8.3 (D75):** the chosen printer is remembered in this phone's `localStorage`. On the owner's Chrome (no `getDevices()`), the first print after reopening the app shows **Reconnect printer**: one tap, with Chrome's chooser listing only that printer.
- **T8.5 (D77):** a slip that can't go out (Always with the printer off, or a failed print) waits in the queue; "N slips waiting" shows at the top of every screen, with **Print waiting slips** and **Show** (the list, each with **Remove**). The queue prints by itself, oldest first, when the printer connects. Voiding takes an order off the queue; a waiting order voided on another phone is dropped when the queue prints.
- **Slip logo (F8-20, D78):** added at the owner's request with T8.5. Not yet tried on the real PT-210: the manual checklist (T8.6) covers it.
- **T8.6 (D79):** a single slip's Print button shows this phone's print record ("Printed 2 times · last 9:41 AM", or "Waiting for the printer"), so a reprint is visibly counted (F8-11, F8-18). The owner's checklist `docs/F8_manual_test.md` adds the logo (F8-20) to F8-19's list. Its test only checks that the checklist covers every case; the results come from the owner.
- **T8.4 (D76):** Off / Ask / Always is kept on this phone too. A Print button's text says what a tap does (Print slip / Connect printer / Reconnect printer / Printing…), and one tap connects and prints. "Always" prints only when the printer is already connected and never opens the chooser by itself. Pay all prints one slip per order. Voided orders have no Print button.

## Out of scope
- Kitchen copy, multiple copies, QR codes, pictures other than the slip logo (F8-20).
- iPhone printing or share-as-image (E3 stays deferred).
- Classic-Bluetooth printers or a native app wrapper.

---
*Changelog:*
- v4.0 (2026-12-09): from the F8 printing brief (§1–§5).
- v4.1 (2026-12-09): spike results (D73): ASCII only, ñ → n. No "Powered by" line on the printed slip (owner).
- v4.2 (2026-12-09): no PAID and no REPRINT line on the printed slip; F8-07 withdrawn; the customer line only when there is a customer (owner).
- v4.3 (2026-12-09): notes for T8.3 and T8.4.
- v4.4 (2026-12-09): F8-20 slip logo in place of the name (owner). F8-10/F8-11: the print status is kept in this phone's print book, not on the order (D77).
- v4.5 (2026-12-09): F8-20 logo size tried at 48mm and 32mm, now about 28mm. The logo is synced with the business (owner). The footer is centred.
