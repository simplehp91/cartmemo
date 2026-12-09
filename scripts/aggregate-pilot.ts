/**
 * Merge per-household pilot exports and compute the pilot thresholds.
 *
 *   npx tsx scripts/aggregate-pilot.ts export1.json export2.json ...
 *
 * Each input is a JSON file exported from Summary -> "Export pilot data (JSON)" on one phone.
 * Prints one line per household and the three thresholds (12/20 week-1 receipt, 8/20 week-2 return, 5/20 decision).
 */
import { readFileSync } from 'node:fs';
import { aggregatePilotExports, parsePilotExport, type PilotExportFile } from '../src/domain/pilotExport.ts';
import { evaluatePilot } from '../src/domain/metrics.ts';

const paths = process.argv.slice(2);
if (paths.length === 0) {
  console.error('usage: npx tsx scripts/aggregate-pilot.ts <export.json> [...]');
  process.exit(2);
}
const files: PilotExportFile[] = [];
for (const path of paths) {
  const parsed = parsePilotExport(readFileSync(path, 'utf8'));
  if (!parsed) {
    console.error(`skipping ${path}: not a GiỏNhớ pilot export`);
    continue;
  }
  files.push(parsed);
}
const result = aggregatePilotExports(files, evaluatePilot, 20);
console.log('household_id,pilot_start_jst,devices,week1_receipt,week2_return,decision');
for (const h of result.households) {
  console.log([h.householdId, h.pilotStartJst, h.devices.join('|'), h.week1Receipt, h.week2Return, h.decision].join(','));
}
console.log('');
console.log(`households in export: ${result.households.length} (denominator ${result.denominator})`);
console.log(`week1 receipt : ${result.week1ReceiptHouseholds}/${result.denominator}  need 12  ${result.week1Pass ? 'PASS' : 'FAIL'}`);
console.log(`week2 return  : ${result.week2ReturnHouseholds}/${result.denominator}  need 8   ${result.week2Pass ? 'PASS' : 'FAIL'}`);
console.log(`decision 14d  : ${result.decisionHouseholds}/${result.denominator}  need 5   ${result.decisionPass ? 'PASS' : 'FAIL'}`);
console.log(`expand        : ${result.expand ? 'YES' : 'NO'}`);
