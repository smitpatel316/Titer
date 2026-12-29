import assert from "node:assert/strict";
import { computeAnnexinQuadrants, parseQuadrantText } from "../src/stats/column/annexin-v-apoptosis-quadrants";
const r = computeAnnexinQuadrants({ counts: [700, 150, 100, 50] });
assert.ok(r.ok && Math.abs(r.livePct - 70) < 1e-9 && Math.abs(r.earlyPct - 15) < 1e-9
  && Math.abs(r.latePct - 10) < 1e-9 && Math.abs(r.necroticPct - 5) < 1e-9
  && Math.abs(r.totalApoptosisPct - 25) < 1e-9);
const p = parseQuadrantText("count\n700\n150\n100\n50");
assert.ok(p.ok && p.counts.length === 4);
assert.ok(!parseQuadrantText("NaN\n150\n100\n50").ok);
assert.ok(!computeAnnexinQuadrants({ counts: [0, 0, 0, 0] }).ok);
console.log("1/1 annexin-v-apoptosis-quadrants tests passed.");
