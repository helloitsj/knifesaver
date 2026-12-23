# KnifeSaver RPG: local demo

Independent prototype modelled on the Base44 prototype at knifesaver-rpg.base44.app, shared by its owner for support. No accounts, no network calls, no analytics. Everything lives in this browser's localStorage. Not affiliated with Korin; the only Korin reference is a plain link to its sharpening page in Settings.

## Run it
- Quickest: double-click `index.html` (works from `file://`; the offline cache only activates over http).
- As an installable PWA: from this folder run `npx serve .` or `python -m http.server 8080`, open http://localhost:8080 and use the browser's Install / Add to Home Screen option.

## Test it
- Logic: `node --test test.js` (28 tests: intervals, XP caps and anti-farming, achievements, ranks, on-time window, streak, shipments, CSV, .ics, backup validation, contrast).
- UI end to end: `node e2e.js [screenshots-folder]` (needs Chrome; drives the real page headlessly: add/log/undo/reorder/sheet/nav, original artwork loads, no horizontal overflow at 320-430px, 16px+ inputs, no console errors).

## Look, layout and artwork (mirrors the original)
Built from the original's public CSS/JS bundle and its public pages (rendered headlessly for comparison; login-gated screens reconstructed from code).
- **Screens:** Home ("Your Knives", level badge top right), Stats ("Your Stats": level card with chef art, three tiles, achievements grid), Add/Edit Knife (red uppercase section headings: Photo, Basic info, Usage, ...), XP Log ("XP History / All your earned experience"), Settings, Knife detail with a "Log Sharpening" bottom sheet.
- **Navigation:** bottom bar Home, Stats, raised round red "+", XP Log, Settings; on the Add screen the "+" turns into the green save check, as in the original.
- **Components:** red-600 primary buttons, red-400 eyebrow labels, white/4% rounded cards with a red hairline, new/worn/rusted edge-condition bar, 刃 empty state, achievement cards with icons and XP rewards, "achievement unlocked" gold toast.
- **Artwork (`assets/`, 54 images, 1.9 MB):** all 54 images the bundle references. 48 are knife pictures: 16 knife types x new/worn/rusted, shown by type and current edge condition. 6 are the chef-rank pixel-art characters by level band (1-5 Culinary Student, 6-10 Dishwasher, 11-15 Line Cook, 16-20 Sous Chef, 21-25 Executive Chef, 26-30 Owner Chef). The logo in `icons/` is the app's logo. Originals were 1024x1024 PNGs (24.9 MB); they are downscaled to 256 px here. No image in the bundle maps to an achievement or screen.
- **Ranks and achievements:** the 17 achievement names, descriptions, icons and XP rewards, and the chef-rank titles, are the original's. The level curve (100 XP x level to advance) matches the original's formula.

## Deliberate differences from the original
- Secondary text is lighter than the original's white/20-40% (about 2.3-3.4:1) so it reaches 4.5:1 (`#A3A3A3`, `#8F8F8F`). Form-control borders are `#8A8A8A` instead of white/10% so controls reach 3:1. Focus rings are solid white.
- Drag-to-reorder and swipe-to-delete exist (mouse drag from the grip, touch swipe left), and every card also has visible up/down buttons and a Delete button on the knife page.
- Achievements count XP-earning sharpenings, not raw logs, so backdated or repeated logs cannot farm them.
- Rank titles keep the original's "Dishwasher" (levels 6-10) because the art matches it. The design review had asked for a gentler ladder; change `RANKS` in `logic.js` to rename.
- Photo upload is local only: the picture is shrunk to 256 px and stored in this browser.
- Sign-in is a demo only (see below). Not replicated: real accounts, the Pro/paid tiers, push/email, the Calendar export screen. No Korin sync or branding.

## Sound effects
Synthesised in the browser with Web Audio (`sfx.js`), no audio files: tap, blade "shing" on sharpening, XP ding, level-up arpeggio, achievement chime, undo, delete, error and sign-in sounds. Settings has an on/off switch, a volume slider and a sample button; the choice is remembered. Android phones also get a short vibration. Browsers only allow audio after a tap, so sound starts with your first tap (important on iPhone).

## Demo sign-in
A fake login screen (display name, email, password, or "Continue as guest"). Nothing is checked or sent, there are no real accounts, and the email and password are never stored: only the display name is kept in this browser. Settings shows who is signed in and has Sign out, which keeps your knives on the device. Do not enter a real password.

## Mobile (iOS and Android)
- Installable PWA: manifest with standalone display, maskable and normal icons, 180 px Apple touch icon, dark splash colours (`#0a0a0a`), offline cache with versioned stale-while-revalidate service worker.
- `viewport-fit=cover` with safe-area padding for notches and home bars; `100dvh` so the browser toolbar does not cut the layout; landscape and small-phone (320 px) rules.
- Inputs are 16 px+ so iOS Safari does not zoom on focus; 48 px touch targets on touch screens; `touch-action: manipulation` removes tap delay; no hover-only behaviour; bottom sheet scrolls inside itself and locks the page behind it.
- Tested by the e2e run at 320, 360, 390 and 430 px wide (no sideways scrolling on any screen). Real-device testing on iOS Safari and Android Chrome is still to do.

## What is in it
- Knives: name, type (original's 16), blade length, usage, bevel, handedness, optional steel and custom HRC, notes, optional photo.
- Sharpening log with visible buttons ("Log sharpening", "Sharpened today"). Due date = last sharpening + interval; interval is 30-180 days from usage and hardness, nudged by the "How sharp is it?" check. Shown as a best window, labelled a placeholder estimate, not knife-care advice.
- Manual shipment timeline per knife (Sent, Received, Sharpening, Shipped back, Returned). Order-feed stub only.
- XP: one sharpening XP per knife per interval, on-time bonus from 7 days before to 14 days after due, small care actions, weekly care streak that forgives one missed week, achievement rewards paid once.
- Whetstones (spendable) is a "coming soon" stub: it would be earned only from verified orders, never from logging.
- Craft mode (plain tracker) vs Quest mode (XP, rank, achievements).
- Reminder toggles are a labelled preview; nothing is sent. The .ics export is the working reminder.
- Exports: CSV (formula-injection safe), JSON backup and import, .ics calendar reminders with alarms.
- Data safety: unreadable storage is copied to a backup key instead of overwritten; storage.persist() requested; log delete has undo and removes the XP it earned.
- Anti-farming: symmetric per-interval cap, no XP for logs older than 30 days or backfilled streak weeks, add-knife XP once per name+type.

## Before publishing anywhere
`icons/logo.png`, the icons derived from it and everything in `assets/` are the app owner's artwork. Keep them to a private repo; before any public release or GitHub Pages site, swap them for neutral artwork (and delete `icons/logo.png` and `assets/`) or get the owner's written OK. Nothing in the repo contains secrets or personal data.
