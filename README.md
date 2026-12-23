# KnifeSaver RPG: local demo

Independent prototype modelled on the Base44 prototype at knifesaver-rpg.base44.app. No accounts, no network calls, no analytics. Everything lives in this browser's localStorage. Not affiliated with Korin; the only Korin reference is a plain link to its sharpening page in Settings.

## Look and feel
Restyled to follow the original KnifeSaver RPG as served publicly (read from its public CSS/JS bundle): near-black `#0a0a0a` page, white text, red-600 primary buttons, red-400 uppercase eyebrow labels with wide tracking, large bold titles, rounded white/4% cards with a red hairline, system sans-serif, a 32rem centred column, a translucent bottom bar, the condition bar (new/worn/rusted), and the 刃 empty state. Icons use the original's KnifeSaver logo (`icons/logo.png`), which belongs to the app's owner.

Deliberate differences from the original (accessibility, kept from the design review):
- Secondary text is lighter than the original's white/20-40% (about 2.3-3.4:1) so it reaches 4.5:1 (`#A3A3A3`, `#8F8F8F`).
- Form-control borders are `#8A8A8A` instead of white/10% so controls reach 3:1.
- Amber "due today" pill uses dark text; focus rings are solid white.
- Single-column on desktop like the original; no drag-to-reorder or swipe-to-delete (a visible Delete button and Undo instead).
- Per-knife photos are replaced by a drawn blade icon.

## Run it
- Quickest: double-click `index.html` (works from `file://`; the offline cache only activates over http).
- As an installable PWA: from this folder run `npx serve .` or `python -m http.server 8080`, open http://localhost:8080 and use the browser's Install option.

## Test it
- Logic: `node --test test.js` (26 tests: intervals, XP caps and anti-farming, on-time window, streak, shipments, CSV, .ics, backup validation, contrast).
- UI end to end: `node e2e.js [screenshots-folder]` (needs Chrome; drives the real page headlessly, 33 checks).

## What is in it
- Knives: name, type, blade length, usage, bevel, handedness, optional steel and custom HRC, notes.
- Sharpening log with a visible "Log sharpening" button (no swipe-only actions). Due date = last sharpening + interval; interval is 30-180 days from usage and hardness, nudged by the "How sharp is it?" check.
- Manual shipment timeline per knife: Sent, Received, Sharpening, Shipped back, Returned. Order-feed stub only.
- XP: one sharpening XP per knife per interval, +on-time bonus for logging from 7 days before to 14 days after due, small care actions (honing, how-sharp test), weekly care streak that forgives one missed week. Levels cost 100 x level. Titles: Deshi, Apprentice, Journeyman, Master.
- Whetstones (spendable) is a stub fixed at 0: it would be earned only from verified orders, never from logging.
- Craft mode (plain tracker) vs Quest mode (XP, rank, achievements).
- Reminder toggles are a labelled preview; nothing is sent. The .ics export is the working reminder.
- Exports: CSV (formula-injection safe), JSON backup and import, .ics calendar reminders with alarms.
- Data safety: unreadable storage is copied to a backup key instead of overwritten; storage.persist() requested; log delete has undo and removes the XP it earned.
- Anti-farming: symmetric per-interval cap, no XP for logs older than 30 days or backfilled streak weeks, add-knife XP once per name+type.
- Estimates are shown as a best window and labelled as placeholders, not knife-care advice.

## Not replicated
- Accounts/login, photo upload, the Pro/paid tiers, and the original's exact copy, achievements and layout (only the fetched bundle was available).
- Any Korin data sync, order feed or branding.
- Real email/push reminders (the toggles are labelled "Preview, not active"; the .ics export is the working reminder).


## Before publishing anywhere
Nothing here has been pushed. `icons/logo.png` and the icons derived from it are the original app owner's artwork: they are kept for a private repo only. Swap them for neutral icons (and delete `icons/logo.png`) before any public release or GitHub Pages site. Nothing in the repo contains secrets or personal data.

