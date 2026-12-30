import assert from "node:assert/strict";
import { computeRepliseqElRatio, computeRepliseqPulseLabel, computeRepliseqSphaseFractions } from "../src/lib/brdu-seq-replication-calc";
const e = computeRepliseqElRatio({ earlyReads: 400, lateReads: 100 });
assert.equal(e.ok && e.timingCall === "Early" && Math.abs(e.log2El - 2) < 1e-9, true);
assert.equal(computeRepliseqPulseLabel({ cultureMl: 10, targetUm: 100, stockMm: 10 }).ok, true);
assert.equal(computeRepliseqSphaseFractions({ cellsPerFraction: 100000, nFractions: 4 }).ok, true);
assert.equal(computeRepliseqElRatio({ earlyReads: 0, lateReads: 10 }).ok, false);
console.log("ok   brdu-seq-replication-calc tests passed");
