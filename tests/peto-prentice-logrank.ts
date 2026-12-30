import assert from "node:assert/strict";
import { computePetoPrenticeLogrank, parsePetoPrenticeText } from "../src/stats/column/peto-prentice-logrank";

const p = parsePetoPrenticeText("2 1 0\n4 1 0\n5 1 0\n6 0 0\n8 1 1\n10 1 1\n12 0 1\n14 1 1");
assert.equal(p.ok, true);
const r = computePetoPrenticeLogrank(p);
assert.equal(r.ok, true);
assert.equal(r.events, 6);
assert.ok(r.chi2 > 3, `expected early-weighted separation chi2=${r.chi2}`);
assert.ok(r.finalWeight > 0 && r.finalWeight < 1);

assert.equal(parsePetoPrenticeText("1 1 0\n2 1 1").ok, false);
console.log("ok   peto-prentice-logrank tests passed");
