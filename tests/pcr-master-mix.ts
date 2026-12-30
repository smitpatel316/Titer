import assert from "node:assert/strict";
import { computePcrMasterMixVolumes, parseMasterMixText } from "../src/stats/column/pcr-master-mix";
const r = computePcrMasterMixVolumes({ reactions: 24, overagePct: 10, volumesUl: [12.5, 1, 1, 9.5] });
assert.ok(r.ok && r.perReactionUl === 24 && Math.abs(r.totalUl - 24 * 26.4) < 1e-9);
const p = parseMasterMixText("reactions,overage\n24,10\n12.5\n1\n1\n9.5");
assert.ok(p.ok && p.volumesUl.length === 4);
assert.ok(!parseMasterMixText("NaN,10\n12.5").ok);
assert.ok(!computePcrMasterMixVolumes({ reactions: 0, overagePct: 10, volumesUl: [1] }).ok);
console.log("1/1 pcr-master-mix tests passed.");
