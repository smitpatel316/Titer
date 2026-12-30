import assert from "node:assert/strict";
import {
  computeLeucovorinRescueDose,
  computeMtxEliminationHalfLife,
  computeMtxNomogramRisk,
  parseStrictFinite,
} from "../src/lib/methotrexate-leucovorin-pk-calc";

assert.equal(parseStrictFinite("10"), 10);
assert.equal(parseStrictFinite(" "), null);
const hl = computeMtxEliminationHalfLife({ c1Um: 10, c2Um: 1, deltaTHr: 24 });
assert.ok(hl.ok && hl.halfLifeHr > 7.1 && hl.halfLifeHr < 7.3 && hl.clearanceStatus.startsWith("Expected"));
const nom = computeMtxNomogramRisk({ hoursPostStart: 48, mtxLevelUm: 1 });
assert.ok(nom.ok && Math.abs(nom.thresholdUm - 1) < 1e-9);
const lcv = computeLeucovorinRescueDose({ bsaM2: 1.8, mtxLevelUm: 1 });
assert.ok(lcv.ok && lcv.doseMgPerM2 === 100 && Math.abs(lcv.totalDoseMg - 180) < 1e-9);
assert.ok(!computeMtxEliminationHalfLife({ c1Um: 1, c2Um: 10, deltaTHr: 24 }).ok);
assert.ok(!computeMtxNomogramRisk({ hoursPostStart: 12, mtxLevelUm: 1 }).ok);
console.log("1/1 methotrexate-leucovorin-pk-calc tests passed.");
