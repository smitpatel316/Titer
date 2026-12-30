import assert from "node:assert/strict";
import { computeWasserstein1dDistance, parseWassersteinText } from "../src/stats/column/wasserstein-1d-distance";

const p = parseWassersteinText("1 2 3 4 5\n4 5 6 7 8");
assert.equal(p.ok, true);
const r = computeWasserstein1dDistance(p);
assert.equal(r.ok, true);
assert.ok(Math.abs(r.w1 - 3) < 1e-9);
assert.ok(Math.abs(r.meanShift + 3) < 1e-9);
assert.equal(parseWassersteinText("1 2 3").ok, false);
console.log("ok   wasserstein-1d-distance tests passed");
