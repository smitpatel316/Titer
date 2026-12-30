import assert from "node:assert/strict";
import { computeTaroneWareLogrank, parseTaroneWareText } from "../src/stats/column/tarone-ware-logrank";

const p = parseTaroneWareText("2 1 0\n4 1 0\n5 1 0\n6 0 0\n8 1 1\n10 1 1\n12 0 1\n14 1 1");
assert.equal(p.ok, true);
const r = computeTaroneWareLogrank(p);
assert.equal(r.ok, true);
assert.equal(r.events, 6);
assert.ok(r.chi2 > 3, `expected clear separation chi2=${r.chi2}`);
assert.ok(r.pValue < 0.08);

// Invalid group / no events fail loudly.
assert.equal(parseTaroneWareText("1 1 2\n2 1 0\n3 1 0\n4 1 0").ok, false);
assert.equal(computeTaroneWareLogrank({ rows: [
  { time: 1, status: 0, group: 0 }, { time: 2, status: 0, group: 0 },
  { time: 3, status: 0, group: 1 }, { time: 4, status: 0, group: 1 },
] }).ok, false);
console.log("ok   tarone-ware-logrank tests passed");
