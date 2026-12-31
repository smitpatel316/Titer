// Sweep 200 pins (Batch 218 math): float exact-multiple floor/ceil,
// DLR post-test overflow, PCF log2 surviving fold overflow, SEM
// small-n normal-approx warning, S/F SpO2>97 caveat, shock-index
// normal band. UNRUN at sweep time; drain gates FAIL-on-base/PASS.
import assert from "node:assert/strict";
import { computeAliPlan } from "../../src/lib/aliquot-freeze-thaw-planner-calc";
import { computeViaVials } from "../../src/lib/vial-wastage-check-calc";
import { computeDlrPosttest } from "../../src/lib/diagnostic-likelihood-ratio-check-calc";
import { computePcfChange } from "../../src/lib/percent-change-fold-check-calc";
import { computeCvvSem } from "../../src/lib/coefficient-variation-check-calc";
import { computeOxySfRatio } from "../../src/lib/oxygenation-index-check-calc";
import { computeMapShockIndex } from "../../src/lib/mean-arterial-pressure-check-calc";

const ali = computeAliPlan({ totalMl: 0.3, aliquotMl: 0.1, overagePct: 0 });
assert.ok(ali.ok && ali.aliquotCount === 3, "0.3/0.1 fills 3 aliquots");
const via = computeViaVials({ doseMg: 0.1, vialMg: 0.3, patients: 3 });
assert.ok(via.ok && via.vialsNeeded === 1 && Math.abs(via.wasteMg) < 1e-9, "exact vial multiple, no fabricated vial");
const dlr = computeDlrPosttest({ pretestPct: 99.99999999999999, likelihoodRatio: 1e12 });
assert.ok(dlr.ok && dlr.posttestPct > 99.9, "post-test ~100% representable, not rejected");
const pcf = computePcfChange({ baseline: 1e-300, followUp: 1e12 });
assert.ok(pcf.ok && pcf.foldChange === null && pcf.percentChange === null && pcf.log2FoldChange > 1000, "log2FC survives fold overflow");
const sem = computeCvvSem({ sd: 5, n: 2 });
assert.ok(sem.ok && sem.warning !== null && /t-based/.test(sem.warning), "small-n SEM warns");
const semBig = computeCvvSem({ sd: 5, n: 100 });
assert.ok(semBig.ok && semBig.warning === null, "large-n SEM no warning");
const sf = computeOxySfRatio({ spo2Pct: 100, fio2Pct: 21 });
assert.ok(sf.ok && /CAUTION/.test(sf.status), "SpO2>97 S/F caveat");
const si = computeMapShockIndex({ heartRateBpm: 70, systolicMmHg: 120 });
assert.ok(si.ok && /^NORMAL/.test(si.status), "SI 0.58 is NORMAL not LOW");
console.log("sweep200 math pins ok");
