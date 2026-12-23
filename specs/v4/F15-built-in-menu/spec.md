# F15 — Products added by hand become built-in

The owner added products in the app and wants them hard-coded, so a new phone starts with them.

**Status: requested by the owner 2026-12-23.** The products themselves are only on the owner's phones; they come from a menu file (Products → Share menu).

## Requirements
- **F15-01 MUST** `npm run menu:builtin -- <file>` reads a menu or backup file and adds the products the built-in menu doesn't have to `seed-menu-v4.json` (both copies): name, category, icon, prices and options. Hidden products are left out. Products already built in are not changed, and it lists what it did.
- **F15-02 MUST** A product built in this way keeps its original id, so a phone that already has it doesn't get a second copy, and what the seller changed there is kept.

---
*Changelog:*
- v4.0 (2026-12-23): first version (owner request).
