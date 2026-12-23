# KnifeSaver demo: design review (2026-12-22)

Five read-only reviewers (UX, UI, product, knife-care domain, gamification). Reviewers read code and screenshots; they did not run the app. Tag **[P]** = depends on placeholder XP/interval numbers, to recheck when the owner's source export arrives. Nothing below has been fixed yet.

## Fix first (logic holes, independent of the placeholder numbers)
1. **XP cap bypass by backdating** (gamification, high). `recentXp` only looks at earlier events, so logging old dates earns 50 XP each. Same for honing and tests. Fix: symmetric cap (abs gap), limit backdating to ~30 days.
2. **Backfilled weeks farm the streak bonus** (high). Fix: weekly bonus only for the current week or one that ended within 7 days.
3. **Add/delete knife farms +10 XP** (med) [P]. Fix: one award per distinct knife, or cap eligible knives.
4. **Corrupt localStorage is silently overwritten** (UX low, product high). Fix: keep the bad blob under a backup key and tell the user; add JSON export and import, call `navigator.storage.persist()`, add `schemaVersion`.
5. **Deleting a log has no confirm or undo, and keeps its XP** (UX high). Fix: undo toast; tie XP events to the log id.

## Reminders (core feature, currently a dead toggle)
- Product high, UX med: label as "Not active yet / Preview only" on the card; add a per-knife "next reminder" date; cheapest working reminder is an `.ics` calendar export with alarms. Email needs an account or backend, which ends the "auth-less" promise.

## UX
- Logging takes 4+ taps. Add one-tap "Sharpened today" on home cards with undo; put the log card above the specs; remember the last method.
- "Needs attention" should list the due knives with their own Log buttons.
- Replace `prompt()` for shipment dates with an inline date input; "Mark" records today.
- Sticky bottom "Log sharpening" action, collapse Shipment and History; the toast covers content.

## UI
- Reminder checkboxes are tiny (need 44px rows). Control borders fail 3:1 (`--line` ~1.9:1): add a lighter `--ctl`. Maskable icons need dedicated full-bleed PNGs and separate "any" icons. Toast needs `aria-hidden` plus a re-announcing live region and a longer timeout. Desktop layout is mostly empty. Smaller: checkmark on selected segment, distinct today/soon pill colours, bold active tab.

## Domain (knife care)
- **High:** [P] intervals look too long for working knives. Relabel usage as home / few times a week / daily pro; show a typical window, not one date; shrink the HRC effect (hard steel holds an edge but chips). Explain honing vs strop vs sharpening; honing rods are wrong for hard Japanese steel; rename "professional" to "Pro service / sent out"; add a "chipped, needs repair" flag.
- **High:** [P] make the how-sharp test concrete (paper and tomato criteria); "still very sharp" should keep the interval, not extend it; rate-limit interval changes.
- Med: add maker, edge angle, last grit; handedness matters only for single-bevel knives; shipment needs tracking number, carrier, cost, quote-approved step and a repair outcome.
- Low: add safety notes (do not test an edge with a thumb; dull knives are more dangerous; store in a saya or block).

## Product
- Smallest useful version is knife list + due date + Log button. Default to Craft mode, treat Quest as an optional layer [P].
- Stubs commit us: tag manual shipment data `source:"manual"` for a future feed; show Whetstones as "coming soon", not a live 0; any real-user copy about a paid service needs Korin's approval.
- `sw.js` cache-first with a fixed version never refreshes: bump per release.
- Success check: share of knives logged within the on-time window, and users still logging at 60 days [P].

## Gamification
- Design intent sound (care over volume, forgiving streak, gentle levels, no serious dark patterns). Rewards volume: XP scales with knife count (fix: household-level care XP or diminishing returns past 3) [P]. Cheap actions are ~60% of XP; raise sharpening to 75-100, cut honing to 3 [P].
- Due-date manipulation (editing usage, repeated tests) inflates the on-time bonus: snapshot due date at log time [P].
- Pacing (3 knives) [P]: Apprentice ~5 weeks, Journeyman ~28, Master ~85. These are the reviewer's estimates, not computed.

## Verdict
Pending from Gordon. Reviewer consensus: fine as a local demo; fix items 1-5 before calling it cheat-resistant or showing it to real users.

## Fix status (2026-12-22, after Jarvis go)
Verified by `node --test test.js` (25/25) and `node e2e.js` (33/33 in headless Chrome).

| Item | Status |
|---|---|
| Corrupt storage overwritten | Fixed: raw blob kept under `knifesaver-demo-v1-corrupt-<time>`, banner shown; `schemaVersion` added; `navigator.storage.persist()` requested |
| JSON export/import, backup nudge | Fixed: validated import, safety copy before replacing, "last backup" shown, home nudge after 30 days |
| Log delete, no undo | Fixed: undo toast (8s); XP is tied to the log id and removed on delete |
| XP cap bypass by backdating | Fixed: cap is symmetric; logs older than 30 days or in the future earn no XP |
| Backfilled streak bonus | Fixed: bonus only for care within the last 7 days |
| Add/delete knife +10 XP | Fixed: once per distinct name+type |
| Interval edits via repeated tests | Fixed: interval changes at most once per 14 days per knife |
| Reminders dead toggle | Labelled "Preview, not active"; working .ics export with per-knife alarms; per-knife reminder preview date |
| Date shown as exact advice | Now a best window (due -7 to +14 days) with "placeholder estimate, not knife-care advice" on the knife page, form and About |
| Honing vs strop vs sharpen, how-sharp criteria, safety | Added plain explainer and concrete paper/tomato criteria; "Pro service / sent out" wording; usage labels (home / few times a week / daily pro) |
| Service worker staleness | Fixed: version constant (now v2, bump per release) plus stale-while-revalidate |
| UI: control borders, checkboxes, maskable icons, toast, desktop, pills | Fixed: `--ctl` border colour (>=3:1, tested), 44px/24px checkbox rows, dedicated maskable and transparent-corner "any" PNGs, toast with undo, re-announcing live region, 6s timeout, desktop 2-column + capped nav, distinct "due today" pill, checkmark on selected options |
| One-tap logging | Fixed: "Sharpened today" on home cards and in Needs attention (remembers last method, undo); log form moved to the top of the knife page; shipment "Mark today" plus inline date editing instead of prompt() |

### Still open (waiting on the owner's source export unless noted)
- [P] Interval lengths, HRC effect, XP values, level cost, title thresholds, Craft-as-default call, "XP scales with knife count" and "cheap actions out-earn sharpening" rebalancing.
- Domain extras not built: maker/brand, edge angle, grit fields; shipment tracking number/carrier/cost/quote step; single-bevel-only handedness; "chipped, needs repair" flag.
- Real email/push reminders (needs an account and a backend).
- Whetstones ledger and shipment `source` tagging for a future order feed.
- Sticky bottom log button and collapsible Shipment/History sections (UX 6).
- Gordon re-check of this revision.
