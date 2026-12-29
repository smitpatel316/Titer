import assert from "node:assert/strict";
import { computeSeahorseOcr, parseOcrPhasesText } from "../src/stats/column/seahorse-ocr-bioenergetics";
const r = computeSeahorseOcr({ phases: [100, 40, 180, 10] });
assert.ok(r.ok && r.basalRespiration === 90 && r.atpLinked === 60 && r.protonLeak === 30
  && r.maximalRespiration === 170 && r.spareCapacity === 80 && r.nonMitochondrial === 10);
const p = parseOcrPhasesText("ocr\n100\n40\n180\n10");
assert.ok(p.ok && p.phases.length === 4);
assert.ok(!parseOcrPhasesText("NaN\n40\n180\n10").ok);
assert.ok(!computeSeahorseOcr({ phases: [100, -1, 180, 10] }).ok);
console.log("1/1 seahorse-ocr-bioenergetics tests passed.");
