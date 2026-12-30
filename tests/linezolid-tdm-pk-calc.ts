import assert from "node:assert/strict";
import {
  computeLinezolidAucMic,
  computeLinezolidStartDose,
  computeLinezolidTroughAdjust,
  parseStrictFinite,
} from "../src/lib/linezolid-tdm-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const st = computeLinezolidStartDose({ weightKg: 70 });
assert.ok(st.ok && st.doseMg === 600);
const ped = computeLinezolidStartDose({ weightKg: 20 });
assert.ok(ped.ok && ped.doseMg === 200 && ped.interval.includes("q8h"));
const adj = computeLinezolidTroughAdjust({ currentDailyMg: 1200, measuredTroughMgL: 10 });
assert.ok(adj.ok && !adj.inBand && Math.abs(adj.newDailyMg - 480) < 1e-9);
const pk = computeLinezolidAucMic({ auc24MgHrL: 240, micMgL: 2 });
assert.ok(pk.ok && Math.abs(pk.aucMicRatio - 120) < 1e-9 && pk.meetsTarget);
assert.ok(!computeLinezolidStartDose({ weightKg: 0 }).ok);
assert.ok(!computeLinezolidTroughAdjust({ currentDailyMg: 1200, measuredTroughMgL: 0 }).ok);
assert.ok(!computeLinezolidAucMic({ auc24MgHrL: 240, micMgL: 0 }).ok);
console.log("1/1 linezolid-tdm-pk-calc tests passed.");
