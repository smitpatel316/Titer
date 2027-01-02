import assert from "node:assert/strict";
import { computeAustinColwell, parseAustinColwellText } from "../src/stats/column/austin-colwell-sim";
assert.equal(parseAustinColwellText("18 2 2 18").ok, true);
const r = computeAustinColwell({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.austinColwell - (2 / Math.PI) * Math.asin(Math.sqrt(0.9))) < 1e-12);
const rHalf = computeAustinColwell({ a: 5, b: 5, c: 5, d: 5 });
assert.equal(rHalf.ok, true); assert.ok(Math.abs(rHalf.austinColwell - 0.5) < 1e-12);
assert.equal(computeAustinColwell({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   austin-colwell-sim tests passed");
