import assert from "node:assert/strict";
import {
  computeFirstOrderKcatKm,
  computeLinearVelocityWindow,
  computeSubstrateDepletionPct,
} from "../src/lib/enzyme-progress-integrated-calc";

const d = computeSubstrateDepletionPct({ s0Um: 100, productFormedUm: 8 });
assert.ok(d.ok && Math.abs(d.depletionPct - 8) < 1e-6 && d.initialRateValid);
const d2 = computeSubstrateDepletionPct({ s0Um: 100, productFormedUm: 25 });
assert.ok(d2.ok && !d2.initialRateValid);
assert.ok(!computeSubstrateDepletionPct({ s0Um: 100, productFormedUm: 120 }).ok);

const w = computeLinearVelocityWindow({ s0Um: 200, velocityUmPerMin: 2, maxDepletionPct: 10 });
assert.ok(w.ok && Math.abs(w.maxProductUm - 20) < 1e-6 && Math.abs(w.maxWindowMin - 10) < 1e-6);

const k = computeFirstOrderKcatKm({ kObsPerS: 0.05, enzymeConcM: 1e-7 });
assert.ok(k.ok && Math.abs(k.kcatOverKmPerMPerS - 5e5) < 1e-3 && k.halfLifeS > 13);
assert.ok(!computeFirstOrderKcatKm({ kObsPerS: 0, enzymeConcM: 1e-7 }).ok);
console.log("1/1 enzyme-progress-integrated-calc tests passed.");
