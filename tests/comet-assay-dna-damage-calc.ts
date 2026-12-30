import assert from "node:assert/strict";
import {
  computeCometMigrationIndex,
  computeCometTailDnaPct,
  computeOliveTailMoment,
  parseStrictFinite,
} from "../src/lib/comet-assay-dna-damage-calc";

assert.equal(parseStrictFinite("25"), 25);
assert.equal(parseStrictFinite(""), null);
const pct = computeCometTailDnaPct({ headIntensity: 750, tailIntensity: 250 });
assert.ok(pct.ok && Math.abs(pct.tailDnaPct - 25) < 1e-9 && pct.damageClass.startsWith("Class 2"));
const otm = computeOliveTailMoment({ tailDnaPct: 25, headMeanPosUm: 10, tailMeanPosUm: 42 });
assert.ok(otm.ok && Math.abs(otm.oliveTailMoment - 8) < 1e-9);
const mig = computeCometMigrationIndex({ totalLengthUm: 60, headDiameterUm: 25 });
assert.ok(mig.ok && Math.abs(mig.netTailLengthUm - 35) < 1e-9 && Math.abs(mig.tailToHeadRatio - 2.4) < 1e-9);
assert.ok(!computeCometTailDnaPct({ headIntensity: 0, tailIntensity: 0 }).ok);
assert.ok(!computeCometMigrationIndex({ totalLengthUm: 20, headDiameterUm: 25 }).ok);
console.log("1/1 comet-assay-dna-damage-calc tests passed.");
