# Pilot metrics: collection procedure

Scope: 20 households, 14 days, Japan. The app is local-only on each phone (no backup, no upload). Receipt image upload
and the back-office path are **not built**; they wait for a decision on a backend.

## Pilot window
Each household has its own start date (`settings.pilotStartJst`, a JST calendar date):
- first launch of a new household: the JST day it was created;
- joining by invite: the JST day the device joined.

Week 1 = days 1-7, week 2 = days 8-14, counted from that start. Nothing is hard-coded to a fixed Monday.

## What each household sends
1. Open **Summary** and tap **Export pilot data (JSON)**. The file `gionho-pilot-<id>.json` contains
   `householdId`, `deviceId` (anonymous per-device id), `pilotStartJst` and the raw metric events with timestamps.
   It contains no receipt images and no receipt text.
2. Send that file to the pilot operator (LINE, mail, whatever the household uses) at the end of week 2
   (day 14 of that household). If a household has two phones, both send their file; the aggregator merges them.
3. The operator saves files in one folder, one file per phone.

## Aggregating
```
npx tsx scripts/aggregate-pilot.ts exports/*.json
```
The script merges events by `eventId`, groups by `householdId`, evaluates each household against **its own**
`pilotStartJst`, and prints one row per household plus:

| Metric | Pass threshold (of 20) |
|---|---|
| Households with a receipt submitted in week 1 | 12 |
| Households returning in week 2 (week-2 receipt or self price-history view, and a week-1 price-flow signal) | 8 |
| Households reporting a purchase decision within 14 days | 5 |

The denominator stays 20 even if fewer files arrive; households that never send a file count as failures.
Files that are not pilot exports are skipped with a message.

## Data safety for testers
Settings shows a notice: data is stored only on this phone, there is no backup, and uninstalling deletes it.
