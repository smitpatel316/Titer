import assert from "node:assert/strict";
import {
  computeDiafiltrationExchange,
  computeFoldConcentration,
  computeMwcoRetentionSizing,
} from "../src/lib/ultrafiltration-mwco-conc-calc";

const fc = computeFoldConcentration({ initialVolMl: 10, finalVolMl: 2, initialConcMgMl: 1, recoveryPct: 90 });
assert.ok(fc.ok && Math.abs(fc.foldFactor - 5) < 1e-6 && Math.abs(fc.finalConcMgMl - 4.5) < 1e-6);
assert.ok(!computeFoldConcentration({ initialVolMl: 2, finalVolMl: 5, initialConcMgMl: 1 }).ok);

const df = computeDiafiltrationExchange({ retentateVolMl: 1, dilutionVolPerWashMl: 9, nWashes: 3 });
assert.ok(df.ok && Math.abs(df.saltRemainingPct - 0.1) < 1e-6 && Math.abs(df.bufferExchangedPct - 99.9) < 1e-6);

const mw = computeMwcoRetentionSizing({ proteinMwKda: 100, safetyFactor: 3 });
assert.ok(mw.ok && mw.standardFilterKda === 30);
console.log("1/1 ultrafiltration-mwco-conc-calc tests passed.");
