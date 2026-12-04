# TalaKita v4 — Grumpy's Refactor: overview

TalaKita is being refocused from a product to sell into a **personal tool for the owner's two businesses**:

| id | Label | Full name | Menu |
|---|---|---|---|
| `grumpys` | Grumpy's | Grumpy's All Day Breakfast | 37 items (breakfast, coffee, milk tea, non-coffee, others) |
| `stall` | Food Stall | Grumpy's Food Stall | 5 items (the interim seed menu) |

**Goals:** keep it simple, make taking and saving orders fast, support **pay-later (unpaid) orders**, and have both real menus available immediately, while still allowing products to be added by hand.

**Already in place and kept:** MVP, v2 (product options, end-of-day close), v3 (E7 page objects, E6 Repeat-last stepper, E8 branding), E9 (Dexie Cloud sync).

**Source:**
- `docs/SPEC_v4_Grumpys.md`: the owner's spec, kept verbatim;
- `specs/v4/seed-menu-v4.json`: both menus in seed format.

## How this spec works
- **Rules for every feature:** `specs/constitution.md`.
- **One folder per feature:** F1–F7, each with a `spec.md` of requirements (MUST / SHOULD / MAY), acceptance scenarios and worked examples.
- **Supporting files:** `design.md` (data model, domain functions, UI, tests), `tasks.md` (build order T0–T14), and `traceability.md` (requirement → tests, written by `npm run trace -- --write`).
- **Test titles start with their requirement IDs:** `test('[F4-03] …')`. `npm run trace` fails if a MUST has no such test.
- **Gates:**
  - **Gate 1 (now):** owner reviews these specs; no code before approval.
  - **Gate 2 (after T8):** owner tries order taking and pay-later on a real phone.
- **Spec changes come before code changes,** each with a changelog line at the bottom of its spec.

## Differences from the source spec (Claude Code)
- **GitLab → GitHub.** "GitLab CI" and "merge requests" mean GitHub Actions and pull requests (DECISIONS D11). `@smoke` runs on pull requests, the full suite on `main`.
- **E9 is not on `main` yet.** It lives on `spike/dexie-cloud`, unmerged (D47–D53). This work is on branch `v4/grumpys`, cut from `spike/dexie-cloud` (Q7).
- **Schema numbering:** E9 already uses Dexie/backup schema v4, so this ships as **v5** when built on E9 (F6 notes, Q7).
- **Seed keys:** the Quesadilla's key differs between today's seed and the new file (Q8).
- **No setup screens:** onboarding today asks for things the app still needs (Q9).
- **CI and the trace script:** `npm run trace` exists from T0 but joins CI in T14. Until then most MUSTs have no tests yet, and every push would fail.

## Open questions (answered by the owner at Gate 1, 2026-12-04)
Each answer below is the owner's choice; all ten matched the proposed default.
1. **Non Coffee 700mL** is +₱36 in the source menu (₱79 → ₱115). Correct? *Default: as given.* **Answer: yes, +₱36.**
2. **Matcha (Milk Tea)** is ₱74, with a note "+₱5 add-on". Is ₱74 the base price, or should it be ₱69 plus a ₱5 add-on option? *Default: ₱74 base, no add-on.* **Answer: ₱74 base, no add-on.**
3. **Lemon (Food Stall) flavors:** real flavor names instead of "Flavored"? *Default: Plain / Flavored (+₱20).* **Answer: Plain / Flavored (+₱20).**
4. **Day close per business:** are the two businesses separate cash boxes? *Default: yes, close per business.* **Answer: yes, separate cash boxes; close per business.**
5. **Breakfast add-ons:** any extras like extra rice or egg at Grumpy's? *Default: none; can be added later as an option group.* **Answer: none for now.**
6. **Lemonade** is fixed at 700mL (₱70), and **Ice Scramble** has 500mL/700mL (+₱10). Correct? *Default: as given.* **Answer: correct as given.**
7. **Base branch (new).** v4 says E9 is in place, but E9 was never approved for `main`. Build v4 on top of the E9 branch, and later merge both to `main` together (sync stays switched off in the normal build), or build on `main` without E9? *Default: on top of E9 (schema v5). Merging to `main` waits for your approval at T14. Production keeps sync off.* **Answer: build on top of E9; schema v5; merge to `main` only with the owner's approval.**
8. **Quesadilla seed key (new).** Phones today have the Quesadilla as `seed/quesadilla`; the new file says `seed/cheese-beef-quesadilla`. *Default: change the key in `seed-menu-v4.json` to `seed/quesadilla`, so it matches and isn't duplicated (the name and price are unchanged).* **Answer: use `seed/quesadilla`; `seed-menu-v4.json` changed accordingly.**
9. **No setup screens: defaults (new).** Onboarding today asks for a phone/staff name, the tax type and the tax base. *Default: phone name "Main phone", tax type "Not sure yet" (hides the estimate until set in Settings), tax base Gross. The old single business name is replaced by each business's full name.* **Answer: Main phone · Not sure yet · Gross.**
10. **Old products not from the seed (new).** On an upgraded phone, products made by hand become Food Stall-only (F6-02). Some may really belong to Grumpy's, or to both. *Default: as F6-02 says (Food Stall only); fix them later in the product editor.* **Answer: Food Stall only.**

---
*Changelog:*
- v4.0 (2026-12-04): from SPEC_v4 intro, §0 and §8, plus Claude Code's differences and Q7–Q10.
- v4.1 (2026-12-04): Gate 1 answers recorded (all defaults); Quesadilla seed key changed to `seed/quesadilla` (Q8).
