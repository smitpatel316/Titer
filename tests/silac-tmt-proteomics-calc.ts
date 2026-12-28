import assert from "node:assert/strict";
import {
  computeSilacIncorporation,
  computeTmtLabeling,
  computeTrypsinDigest,
} from "../src/lib/silac-tmt-proteomics-calc";

// 1. SILAC incorporation
const s = computeSilacIncorporation({ heavyIntensity: 960, lightIntensity: 40 });
assert.equal(s.ok, true);
assert.ok(Math.abs(s.incorporationPct - 96) < 1e-12);
assert.ok(Math.abs(s.hlRatio - 24) < 1e-12);

// 2. TMT labeling
const t = computeTmtLabeling({ proteinUgPerChannel: 50, channels: 16 });
assert.equal(t.ok, true);
assert.equal(t.reagentPerChannelUg, 200);
assert.equal(t.totalReagentMg, 3.2);
assert.equal(computeTmtLabeling({ proteinUgPerChannel: 50, channels: 1 }).ok, false);

// 3. Trypsin digest
const d = computeTrypsinDigest({ proteinUg: 100, reactionVolUl: 100, enzymeRatioDenom: 50, enzymeStockUgUl: 0.5 });
assert.equal(d.ok, true);
assert.equal(d.proteaseUg, 2);
assert.equal(d.proteaseUl, 4);
assert.equal(d.dttUl, 5);
assert.equal(d.iaaUl, 7.5);
assert.equal(d.finalPeptideUgUl, 1); // final-volume semantics
assert.equal(s.doublingsForTarget, 0); // 96% already past 95% target

console.log("silac-tmt-proteomics-calc: 3/3 checks passed");
