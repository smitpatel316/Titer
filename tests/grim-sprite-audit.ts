import assert from "node:assert/strict";
import { computeGrimGrimmerAudit } from "../src/stats/column/grim-sprite-audit";

// 1. Impossible mean fails GRIM (n=20 can only produce multiples of 0.05)
const bad = computeGrimGrimmerAudit({ mean: 3.42, sd: 1.0, n: 20, decimals: 2 });
assert.equal(bad.ok, true);
assert.equal(bad.grimConsistent, false);
assert.equal(bad.grimmerConsistent, false);

// 2. Consistent integer dataset passes both GRIM and GRIMMER
const vals = [1, 2, 2, 3, 3, 4, 4, 5, 5, 6];
const m = vals.reduce((a, b) => a + b, 0) / vals.length;
const s = Math.sqrt(vals.reduce((a, v) => a + (v - m) ** 2, 0) / (vals.length - 1));
const good = computeGrimGrimmerAudit({ mean: Number(m.toFixed(2)), sd: Number(s.toFixed(2)), n: 10, decimals: 2 });
assert.equal(good.ok, true);
assert.equal(good.grimConsistent, true);
assert.equal(good.grimmerConsistent, true);

// 3. Guards
assert.equal(computeGrimGrimmerAudit({ mean: 3, n: 1 }).ok, false);
assert.equal(computeGrimGrimmerAudit({ mean: 3, n: 10, decimals: 5 }).ok, false);
assert.equal(computeGrimGrimmerAudit({ mean: 3, sd: -1, n: 10 }).ok, false);

console.log("grim-sprite-audit: 3/3 checks passed");
