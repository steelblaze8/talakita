# F8 printing — real PT-210 test (owner)

This is the checklist for specs/v4 F8-19: the things the automated tests can't prove, because they use a pretend printer. It takes about 30 minutes. Write what you see in the **Result** column: ✅, or ❌ with a short note or a photo name. Photos of the printed slips help most. Note anything surprising, even when the step "passed".

## Before you start
- **Phone:** your Android phone with **Chrome**. Bluetooth on. Location may also need to be on: Chrome asks for it the first time.
- **Printer:** GOOJPRT PT-210, charged, paper loaded. If it was paired in Android's Bluetooth settings before, that's fine; the app connects through Chrome either way.
- **Address:** on the computer, in the `talakita` folder, run these three commands, each in its own terminal tab, then open the `https://….trycloudflare.com` address the last one prints, on the phone:
  1. `npm run build`
  2. `npm run preview`
  3. `npx cloudflared tunnel --url http://localhost:4173`

  This preview is a separate app with its own data, so nothing here touches your real sales. Its address changes each time the tunnel starts.
- **Logo file:** have the Grumpy's logo picture on the phone (Downloads or Photos).
- **Menu:** the preview starts with your two menus, so you can sell real items.

## Connect
| # | Do this | Expect | Result |
|---|---|---|---|
| C1 | Settings → Printer | "No printer yet", **Connect printer**, and Print after saving an order: **Off** chosen | |
| C2 | **Connect printer** → pick PT-210 in Chrome's list | Status "PT-210: connected" | |
| C3 | **Test print** | A slip: "TalaKita test print", the printer name, the time, a sample line, a bold tall TOTAL. "Test slip sent." on screen | |
| C4 | Close Chrome fully (swipe it away), open the address again → Settings → Printer | "PT-210: not connected" and **Reconnect printer**. One tap on it, then PT-210 in Chrome's list → connected | |

## Slips
| # | Do this | Expect | Result |
|---|---|---|---|
| S1 | Grumpy's: sell 2 items, one with options (e.g. a coffee with a size) → **Paid** with cash ₱500 → open the slip → **Print slip** | Business name at the top (no logo yet), ORDER SLIP, date/time and #number, items with options on the next line, Subtotal, bold TOTAL, Cash and Change. No "Powered by", no PAID line. Footer "This is not an official receipt/invoice." | |
| S2 | Look at the prices on S1 | ₱ prints as **P** (e.g. P109.00), and the columns line up on the right | |
| S3 | Sell an item with ñ or an accent in its name (rename one for the test, e.g. "Piña Shake") → print | "Pina Shake": no stray Chinese characters or missing letters after it | |
| S4 | Sell with **Pay later**, customer "Ate Joy" → print from Unpaid | "Customer: Ate Joy" and a black **UNPAID** box under TOTAL | |
| S5 | Open that slip → **Mark paid** → print again | No UNPAID box; Cash and Change if you entered cash | |
| S6 | Print the S1 slip a **second time** from History | The same slip again, with no REPRINT line. Under the button: "Printed 2 times · last …" | |
| S7 | A Senior/PWD sale with a name and ID → print | The discount line prints; the name and ID do **not** | |
| S8 | A long product name (rename one to about 40 letters) → print | It wraps onto a second line; nothing is cut off at the right edge | |

## Print after saving: Ask and Always
| # | Do this | Expect | Result |
|---|---|---|---|
| A1 | Settings → Printer → **Ask** → make a sale | A big **Print slip** button under "Saved"; one tap prints | |
| A2 | Choose **Always** → make a sale | It prints by itself; the next sale can start at once | |
| A3 | Still on Always: two Pay later orders → Unpaid → **Pay all** | Two slips, one per order, each "Paid together with 1 other order" | |

## Waiting slips (the printer off)
| # | Do this | Expect | Result |
|---|---|---|---|
| Q1 | Still on Always: **switch the printer off**. Make 2 sales | Each saves at once. A bar at the top: "2 slips waiting" | |
| Q2 | **Show** → **Remove** one | "1 slip waiting" | |
| Q3 | Make one more sale, then void it (History → open → Void) | It leaves the list: still "1 slip waiting" | |
| Q4 | Switch the printer **on** → Settings → Printer → **Reconnect printer** | The waiting slip prints by itself; the bar goes away | |
| Q5 | Printer off again, make a sale, printer on, then tap **Print waiting slips** on the bar | It reconnects (Chrome's list, one tap) and prints the slip | |

## Logo
| # | Do this | Expect | Result |
|---|---|---|---|
| L1 | Settings → Printer → Slip logo → Grumpy's → **Add logo** → pick the logo | A black-and-white preview of the logo. The Food Stall still says "Prints the name" | |
| L2 | Grumpy's sale → print. Time it from the tap to the end of printing | The logo at the top, **full width, centred, whole**: no garbled lines, gaps, stripes or random characters. No business name under it; ORDER SLIP follows. Note the seconds | |
| L3 | Look closely at the logo | The lettering and the face are clear. Note any part that came out too dark or broken up | |
| L4 | Print 3 logo slips in a row (Pay all, or tap Print 3 times) | All three complete and identical; the printer doesn't stall or skip | |
| L5 | Food Stall sale → print | The name "Grumpy's Food Stall", no logo | |
| L6 | Grumpy's → **Remove logo** → print a slip | The name is back | |

## Battery and odd cases
| # | Do this | Expect | Result |
|---|---|---|---|
| B1 | Let the printer battery run low (its light blinks or turns red), then print a logo slip and a text slip | Note what happens: prints fine, prints faint, stops halfway, or nothing. If it stops, the app should say "PT-210: problem" or "not connected", and the slip should wait in the bar | |
| B2 | Walk away from the printer (another room) and print | The app shows a problem or not connected, the slip waits, and it prints once you're back and reconnect | |
| B3 | Open the paper cover while printing (or run out of paper) | Note what the printer and the app do | |

## When you're done
Send Claude the tables (or photos of them) and photos of the slips, especially the logo (L2) and the low battery (B1). Anything that fails goes into `docs/DECISIONS.md` and gets fixed before deploying (T8.7).
