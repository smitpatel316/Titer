import assert from "node:assert/strict";
import {
  computeCsfUnboundRatio,
  computeKpTotalPartition,
  computeKpuuUnboundBrain,
} from "../src/lib/pk-brain-kp-uu-unbound-calc";

const kp = computeKpTotalPartition({ aucBrain: 200, aucPlasma: 100 });
assert.ok(kp.ok && Math.abs(kp.kp - 2) < 1e-6);

const kpuu = computeKpuuUnboundBrain({ kp: 2, fuBrain: 0.05, fuPlasma: 0.2 });
assert.ok(kpuu.ok && Math.abs(kpuu.kpuu - 0.5) < 1e-6);
assert.ok(!computeKpuuUnboundBrain({ kp: 2, fuBrain: 1.5, fuPlasma: 0.2 }).ok);

const csf = computeCsfUnboundRatio({ cCsf: 10, cPlasmaTotal: 100, fuPlasma: 0.2 });
assert.ok(csf.ok && Math.abs(csf.csfToCuPlasma - 0.5) < 1e-6);
console.log("1/1 pk-brain-kp-uu-unbound-calc tests passed.");
