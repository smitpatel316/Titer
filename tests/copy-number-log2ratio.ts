import assert from "node:assert/strict";
import { computeCopyNumberLog2, parseCnSegmentText } from "../src/stats/column/copy-number-log2ratio";
const r = computeCopyNumberLog2({ segments: [
  { log2Ratio: 1.4, lengthKb: 500 }, { log2Ratio: 0.05, lengthKb: 2000 },
  { log2Ratio: -1.2, lengthKb: 300 }, { log2Ratio: 0.4, lengthKb: 800 }] });
assert.ok(r.ok && r.amplifications === 1 && r.deletions === 1);
assert.ok(r.ok && Math.abs(r.fractionAltered - 1600 / 3600) < 1e-12);
const p = parseCnSegmentText("log2,kb\n1.4,500\n0.05,2000\n-1.2,300");
assert.ok(p.ok && p.segments.length === 3);
assert.ok(!computeCopyNumberLog2({ segments: [{ log2Ratio: 1, lengthKb: 0 }, { log2Ratio: 0, lengthKb: 1 }, { log2Ratio: 0, lengthKb: 1 }] }).ok);
console.log("1/1 copy-number-log2ratio tests passed.");
