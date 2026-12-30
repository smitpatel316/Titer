import assert from "node:assert/strict";
import { computeClsiEp27ErrorGrid, parseEp27PairsText } from "../src/stats/xy/clsi-ep27-error-grid";

const p = parseEp27PairsText("65 62\n95 102\n140 135\n210 225\n300 280");
assert.ok(p.ok);
const r = computeClsiEp27ErrorGrid(p);
assert.ok(r.ok && r.counts.A === 5 && r.pctA === 100 && r.isoPassPct === 100);
const ext = computeClsiEp27ErrorGrid({
  pairs: [
    { ref: 60, test: 220 }, // Zone E
    { ref: 260, test: 120 }, // Zone D
    { ref: 100, test: 230 }, // Zone C
    { ref: 100, test: 130 }, // Zone B
    { ref: 100, test: 102 }, // Zone A
  ],
});
assert.ok(ext.ok && ext.counts.A === 1 && ext.counts.B === 1 && ext.counts.C === 1 && ext.counts.D === 1 && ext.counts.E === 1);
assert.ok(!parseEp27PairsText("100 100\n200 200").ok);
console.log("1/1 clsi-ep27-error-grid tests passed.");
