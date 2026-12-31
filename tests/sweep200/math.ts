// Sweep 200 pins (Batch 218 math): float exact-multiple floor/ceil,
// DLR near-100% boundary (not an overflow pin), PCF log2 surviving fold overflow, SEM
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
assert.ok(ali.ok && ali.aliquotCount === 3 && ali.remainderMl === 0, "0.3/0.1 fills 3 aliquots, no -0.00 remainder");
const aliBig = computeAliPlan({ totalMl: 1e12, aliquotMl: 500000000125, overagePct: 0 });
assert.ok(aliBig.ok && aliBig.aliquotCount === 1 && aliBig.remainderMl === 499999999875, "genuine aliquot deficit not snapped up (CR #1027)");
const via = computeViaVials({ doseMg: 0.1, vialMg: 0.3, patients: 3 });
assert.ok(via.ok && via.vialsNeeded === 1 && via.wasteMg === 0 && via.wastePct === 0, "exact vial multiple, no fabricated vial or -0 waste");
const viaTiny = computeViaVials({ doseMg: 1e-9, vialMg: 1, patients: 1 });
assert.ok(viaTiny.ok && viaTiny.vialsNeeded === 1, "tiny positive dose still needs 1 vial (CR #1027)");
const viaBig = computeViaVials({ doseMg: 500000000125, vialMg: 1e12, patients: 2 });
assert.ok(viaBig.ok && viaBig.vialsNeeded === 2 && viaBig.wasteMg === 999999999750, "genuine vial excess not snapped down (CR #1027)");
const dlr = computeDlrPosttest({ pretestPct: 99.99999999999999, likelihoodRatio: 1e12 });
assert.ok(dlr.ok && dlr.posttestPct > 99.9, "post-test ~100% representable, not rejected");
const pcf = computePcfChange({ baseline: 1e-300, followUp: 1e12 });
assert.ok(pcf.ok && pcf.foldChange === null && pcf.percentChange === null && pcf.log2FoldChange > 1000, "log2FC survives fold overflow");
const pcfEdge = computePcfChange({ baseline: 1e-300, followUp: 179900000 });
assert.ok(pcfEdge.ok && pcfEdge.foldChange === null && JSON.stringify(pcfEdge.tableData).includes(">1.79e308") && !JSON.stringify(pcfEdge.tableData).includes(">1.8e308"), "overflow sentinel is a true lower bound (CR #1027)");
const sem = computeCvvSem({ sd: 5, n: 2 });
assert.ok(sem.ok && sem.warning !== null && /t-based/.test(sem.warning), "small-n SEM warns");
const semBig = computeCvvSem({ sd: 5, n: 100 });
assert.ok(semBig.ok && semBig.warning === null, "large-n SEM no warning");
const sf = computeOxySfRatio({ spo2Pct: 100, fio2Pct: 21 });
assert.ok(sf.ok && /CAUTION/.test(sf.status), "SpO2>97 S/F caveat");
const si = computeMapShockIndex({ heartRateBpm: 70, systolicMmHg: 120 });
assert.ok(si.ok && /^NORMAL/.test(si.status), "SI 0.58 is NORMAL not LOW");
console.log("sweep200 math pins ok");
