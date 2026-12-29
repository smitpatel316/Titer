import assert from "node:assert/strict";
import { computeA260Purity, parsePurityText } from "../src/stats/column/a260-purity-ratios";
const r = computeA260Purity({ samples: [{ a260: 0.9, a280: 0.5, a230: 0.45 }] });
assert.ok(r.ok && Math.abs(r.meanRatio280 - 1.8) < 1e-12 && Math.abs(r.meanDnaNgUl - 45) < 1e-9 && r.pureCount === 1);
const p = parsePurityText("a260,a280,a230\n0.9,0.5,0.45");
assert.ok(p.ok && p.samples.length === 1);
assert.ok(!parsePurityText("NaN,0.5,0.45").ok);
assert.ok(!computeA260Purity({ samples: [{ a260: 0.9, a280: 0, a230: 0.45 }] }).ok);
console.log("1/1 a260-purity-ratios tests passed.");
