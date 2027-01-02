import assert from "node:assert/strict";
import { computeGowerLegendre, parseGowerLegendreText } from "../src/stats/column/gower-legendre-sim";
assert.equal(parseGowerLegendreText("18 2 2 18").ok, true);
const r = computeGowerLegendre({ a: 18, b: 2, c: 2, d: 18, theta: 1.5 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.gowerLegendre - 6 / 7) < 1e-12);
assert.equal(computeGowerLegendre({ a: 18, b: 2, c: 2, d: 18, theta: 0 }).ok, false);
console.log("ok   gower-legendre-sim tests passed");
