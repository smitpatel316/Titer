import assert from "node:assert/strict";
import {
  computeVoriHepaticChildPugh,
  computeVoriStartDose,
  computeVoriTroughAdjust,
  parseStrictFinite,
} from "../src/lib/voriconazole-cyp2c19-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const st = computeVoriStartDose({ weightKg: 70 });
assert.ok(st.ok && st.loadingDoseMg === 420 && st.maintenanceDoseMg === 280);
const adj = computeVoriTroughAdjust({ currentDoseMg: 200, measuredTroughMgL: 0.8, targetTroughMgL: 2.5 });
assert.ok(adj.ok && !adj.inRange && Math.abs(adj.newDoseMg - 625) < 1e-9);
const hep = computeVoriHepaticChildPugh({ standardMaintMg: 200, reductionPct: 50 });
assert.ok(hep.ok && hep.reducedMaintMg === 100);
assert.ok(!computeVoriStartDose({ weightKg: 0 }).ok);
assert.ok(!computeVoriTroughAdjust({ currentDoseMg: 200, measuredTroughMgL: 0 }).ok);
assert.ok(!computeVoriHepaticChildPugh({ standardMaintMg: 200, reductionPct: 100 }).ok);
console.log("1/1 voriconazole-cyp2c19-pk-calc tests passed.");
