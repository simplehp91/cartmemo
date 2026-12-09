# GiỏNhớ (CartMemo)

A shared family grocery list that remembers what you paid, at which store, and whether the pack got smaller. The first pilot is 20 households in Japan, shopping two supermarket chains, with at most 10 repeat items per household.

GiỏNhớ is the Vietnamese name. The app speaks Japanese, Vietnamese, and English. Pilot prices are yen only; there is no currency switch.

## What it refuses to copy

Public reviews of the apps people already use, not download counts:

- **Listonic** puts hard-to-close full-screen ads in the way, and makes deletion too easy. GiỏNhớ has no interstitial, and delete has undo.
- **Bring!** uses large tiles that cut names off. GiỏNhớ uses rows. The name and size stay readable at the shelf.
- **OurGroceries** checks an item when you tap its name, and ads can look like a family member added them. Here the checkbox is the only tick, and nothing sponsored is written into a list.
- **Out of Milk** has been reported to drop or resurrect shared edits. Edits apply on this phone first. Sync is an idempotent log with tombstones, so a delete does not come back.

Price-only calculator apps are a different product. The price features sit on the list a household already opens every week.

## Pilot, in one page

| Priority | What shipped |
| --- | --- |
| P0 Family list | Household, lists, add / edit / checkbox / delete / undo. Invite text merges another phone. |
| P0 Price memory | One tap on a row opens the last paid price per branch, with date, size, and discount or estimate. Two branches do not overwrite each other. |
| P0 Shelf compare | Two packs, offline. Result is ¥/100g, ¥/100ml, or ¥/piece. Mismatched units and unresolved tax are refused. |
| P0 Shrinkflation | Card only for the strict case below. Four tests, only the shrunk case shows it. |
| P0 Receipt | Photo or library, crop, submit, return to the list as "processing". A processor queue corrects the draft. The household reviews before any price is saved. The same image cannot be submitted twice. Uncertain lines are not compared. |
| P0 Language and metrics | ja / vi / en. Japanese devices start in Japanese. Weekly JST export and the three pilot scores. |
| P1 Ads | Off. `src/pilot/config.ts` `adsEnabled` is false. The only legal placement is one labeled banner on Summary. |
| P1 Less typing | Confirmed chain aliases are stored when a person matches or creates a line. JAN wins over alias. Fuzzy names only suggest. |
| P2 | Not in this build. No community price database. |

Ads stay off for the pilot. There is no interstitial API and no sponsored add button.

## Run it

Requirements: Node 22, npm, and the Expo Go app or a simulator. This project is Expo SDK 58.

```bash
npm install
npm test
npm run typecheck
npx expo start
```

Then:

- Phone: scan the QR code with Expo Go.
- iOS simulator: press `i` in the terminal (macOS).
- Android emulator: press `a`.
- Browser: press `w`, or `npx expo start --web`.

Screens from a browser pass are in `docs/screenshots/`. Android emulator shots (list, two store prices, shrinkflation card, Japanese receipt review, Japanese settings) are in `docs/screenshots/android/`.

A real first launch starts with an empty household: no sample prices, receipts or lists. Demo data (a Japanese household with イオン渋谷店 and 西友三軒茶屋店, milk priced at both stores, a shrinkflation example, one processing receipt and one draft) exists only when the build sets `EXPO_PUBLIC_DEMO_SEED=1`, which CI does for the Maestro run.

Language follows the phone: `ja`, `vi`, or `en`. Anything else starts in English. Currency starts at JPY. Change both in Settings.

## How the flows work

**List.** Type to add. Suggestions come from items you already buy. Tick only the checkbox. Tap the name for prices. Delete sits on the row and can be undone for a few seconds.

**Price memory.** The row shows the latest purchase. The item screen lists one latest price per branch. A promo, an estimate, or a missing size is labeled and is not treated as a normal comparable price.

**Shelf compare.** Enter price, size, unit, pack count, and tax basis for two packs. Included tax is used as printed. Pre-tax is converted only when you supply 8% or 10%, and the result is marked an estimate. Unknown tax stops the compare.

**Shrinkflation card** (`Có thể gói đã nhỏ đi` / 中身が減ったかもしれません) appears only when all of these are true:

1. Same confirmed product line.
2. Same branch.
3. Both sizes were printed or explicitly confirmed, not inferred from the name.
4. The new pack is smaller.
5. The regular tax-included price did not go down. Promo prices and estimated tax conversions do not count.

Tests cover shrunk, different line, promo, and missing size. Only the first returns a card.

**Receipt.** Capture or pick a photo. `allowsEditing` opens the system crop. Warnings for a possibly blurry file, or a missing store, date, or total, do not block submit. Submit writes status `processing` and leaves the list immediately. Submitting the same image hash again does nothing and does not log another `receipt_submitted`.

The processor opens Settings → processing queue, reads the photo or pastes OCR text, and runs the Japanese parser. "Sample OCR text" fills a fixture so the path can be tried without a recognizer. Marking the draft ready is what the household reviews. Uncertain lines offer Match, Create, or Skip. Confident lines are preselected. Save stores only the selected lines. Unknown tax or missing size can still be saved as history, but `comparable` stays false, so shelf compare and the shrinkflation card ignore them.

Nothing in the parser guesses grams or millilitres from the product name, or a tax rate from the product name. 税込 / 内税 means included. 税抜 / 外税 means pre-tax. A `※` mark uses a rate only when the receipt itself explains it. 値引 directly under an item is that item's discount and makes the price a promo. クーポン and discounts after 小計 stay on the receipt and are not split across lines. Printed tax-group totals are kept for reconciliation and are not pushed back onto lines.

**Metrics.** Events carry a pseudonymous id, a timestamp, an event id, and `self` or `notification`. Notification opens are stored and then ignored by the scorecard. App opens are not events. The Summary screen exports one row per household per JST week, plus:

- Week 1 receipt: distinct households with a real `receipt_submitted` on pilot days 1–7. Target 12 of 20.
- Week 2 return: households that used a price flow in week 1 and, on days 8–14, opened price history themselves or submitted another receipt. Target 8 of 20.
- Decision: `purchase_decision_reported` within 14 days with an item, a price, and switch pack, switch store, or skip. "No change" is not counted. Target 5 of 20.

Each household counts once. The denominator stays 20. Day 1 is `pilotStartJst` in Settings data, default `2026-12-07`, which is a JST calendar date. Edit it in the document or in `src/pilot/config.ts` before a real cohort.

**Sharing.** Settings creates an invite link (`gionho://join/<token>?h=…&n=…`) through the server; the other phone opens the link (or pastes it in Settings) and joins. The link carries no receipts or events. Same op id is applied once. Two offline adds with different ids both survive. A deleted row stays deleted unless a newer explicit restore (undo) arrives.

## Architecture

```
src/app            Expo Router screens. Tabs: Lists, Compare, Summary, Settings.
src/domain         Pure rules: money, tax, compare, shrinkflation, receipt parse, match, metrics, sync.
src/data           Document mutations, seed, sqlite-backed localStorage, sync transport, invite codec.
src/state          React context. Writes hit the phone first, then an outbox.
src/ocr            Recognizer interface. The pilot engine is manual text plus the parser.
src/ads            Placement rule. Summary only, and only when the pilot flag is on.
src/pilot          Japan pilot constants, including adsEnabled: false.
src/i18n           ja, vi, en. A missing key fails typecheck.
```

The household is one JSON document. On a phone it is stored through `expo-sqlite`'s `localStorage` polyfill, so it survives restarts and works offline. The web build uses the browser's `localStorage`. The repository methods are plain functions in `src/data/mutations.ts`, which is what the tests call.

Sync is a log of `upsert | delete | restore` operations. `LocalSyncTransport` acknowledges the outbox and has nothing to pull. `SupabaseSyncTransport` turns on when both variables in `.env.example` are set. The client polls every 2 seconds, which is the online budget of "the other phone sees it within 3 seconds" once a server is actually there. This repo does not have Supabase credentials, so that path is implemented and unconfigured. `docs/supabase.sql` creates `sync_ops` with row level security denied until you replace the placeholder policy with household membership. Do not ship the anon key in a public build before that.

Joining a household needs the server (Supabase) to redeem the invite token; without it the app stays local to one phone.

### OCR

`OcrEngine` is `available()` and `recognize(uri)`. The checked-in engine is `manual`: it does not pretend to read pixels. The processor pastes text, or taps the sample fixture, and `parseJapaneseReceipt` extracts lines. That parser is covered by tests, including 8% and 10% tax, item versus cart discounts, pack counts (`500g×2`), half-width katakana, JAN codes, and Reiwa dates.

On-device recognition is intentionally not a dependency. `expo-text-extractor` (ML Kit on Android, Apple Vision on iOS) is not inside Expo Go, and a static import would break this bundle. When you move to a dev client:

```bash
npx expo install expo-text-extractor
```

Then implement `OcrEngine` as described in `src/ocr/engine.ts` and assign it to `activeOcrEngine`. Web has no ML Kit build. A dev client is also required before a store build.

Receipt images stay on the device that captured them and inside the household document the invite copies. They are not fields on metric events. Deleting them after the pilot is an operator step: clear `imageUri` on the receipt rows before you keep the export. The app does not upload images anywhere in this build.

### Ads and the remove-ads stub

`resolveBanner` returns show only when `adsEnabled` is true, the remove-ads flag is false, and the placement is `summary`. Lists, compare, capture, review, and settings do not mount it. Google's test banner and rewarded unit ids live in `src/pilot/config.ts` for a later AdMob adapter. There is no interstitial id.

Settings has a remove-ads stub (`gionho.remove_ads`) that sets `adsRemoved` on this phone. It does not contact a store. Wire StoreKit or Play Billing in a dev client when ads are turned on after the pilot.

## Native smoke tests

`.github/workflows/native.yml` runs on `workflow_dispatch` and on every push to `main`.

- **iOS** uses one `macos-15` runner: Expo prebuild, a Debug simulator build with signing turned off, one booted iPhone simulator, then the Maestro flow in `.maestro/core.yaml`. macOS minutes on a private repo cost 10x, so this job is a single simulator and a 35 minute cap.
- **Android** uses an `ubuntu-latest` emulator and the same Maestro flow.

Screenshots and the Xcode log are uploaded as artifacts for seven days. A Mac is not required to author the app. This VM cannot boot an iOS simulator, so the iOS job is the check. A debug native build loads its JavaScript from Metro. The workflow starts Metro, and the Android job runs `adb reverse tcp:8081 tcp:8081` before Maestro, because the emulator cannot see the host's localhost.

## Tests

```bash
npm test
npm run typecheck
```

Vitest covers money (JPY), unit compare, the four shrinkflation cases, Japanese receipt parsing, JAN then alias then fuzzy-only suggestions, duplicate receipt images, uncertain lines excluded from comparison, JST weeks, the pilot scorecard, sync merge, and the ad placement rule.

## What is next

P1, after the pilot habits are real:

- Turn on Supabase, replace the locked RLS policy, and confirm two phones see an add within 3 seconds.
- Dev-client OCR, plus a per-chain receipt template once two chains are boringly reliable.
- JAN barcode scan, or a label photo, for size. Still do not infer size from the name.
- One labeled summary banner, then the remove-ads purchase. Still no interstitial and no sponsored rows.

P2, only after the three metrics pass with denominator 20:

- More chains.
- Reading two shelf labels with the camera.
- A price trend that is more than the shrinkflation card.

Not in this product: a community price database.

## Project layout notes for the next editor

- Domain code must not import React Native. That is why tests do not need a device.
- Checkbox handlers and row handlers are separate on purpose. Do not merge them.
- `comparable` is the gate for unit price and shrinkflation. Price history can show a row with `comparable: false`.
- New copy goes in `src/i18n/messages.ts` in all three languages. Japanese is the pilot voice.
- Native tabs are `src/app/(tabs)/_layout.tsx`. Web uses `_layout.web.tsx`. Do not nest native tabs.
