// Sweep195 Lane C pins (Batches 149-151) — UNRUN per sweep protocol.
import assert from "node:assert/strict";
import { computeBuishandRangeChangepoint } from "../../src/stats/column/buishand-range-changepoint";
import { computeClsiC28PartitionHarris } from "../../src/stats/column/clsi-c28-partition-harris";
import { computeCsaC2AbsorptionAdj } from "../../src/lib/cyclosporine-c0-c2-pk-calc";
import { computeScMultipletRate, computeScSequencingReadsBudget, computeScTargetLoadCells } from "../../src/lib/single-cell-multiplet-poisson-calc";
import { computeClsiEp32MetrologicalTrace } from "../../src/stats/column/clsi-ep32-metrological-trace";
import { computeLmwhEnoxaparinRenal, computeUfhAntiXaTitration, computeUfhBolusInfusion } from "../../src/lib/heparin-anti-xa-dosing-calc";
import { computeSnQnRousseeuwScale } from "../../src/stats/column/sn-qn-rousseeuw-scale";
import { computeTetradMapDistance } from "../../src/lib/yeast-tetrad-dissection-calc";
import { computeLambdaMoiLysatePrep, computeLambdaPfuTiter } from "../../src/lib/phage-lambda-packaging-calc";
import { computeWarfarinSplitDailyRegimen, computeWarfarinWeeklyAdjPct } from "../../src/lib/warfarin-inr-maintenance-calc";
import { finiteOk } from "../../src/lib/finite-result";

// finiteOk covers nested/array/string outputs.
assert.ok(!finiteOk({ ok: true, nested: { a: [1, Number.POSITIVE_INFINITY] } }).ok);
assert.ok(!finiteOk({ ok: true, label: "value NaN here" }).ok);

// Buishand: Q95 crit at n=10 is 1.14 (was the Q90 value 1.05); tiny scale OK.
const bui = computeBuishandRangeChangepoint({ values: [10, 10.5, 9.8, 10.2, 10.1, 15.1, 14.9, 15.3, 15.0, 14.8].map((v) => v * 1e-13) });
assert.ok(bui.ok && bui.changeIndex === 5 && Math.abs(bui.qCrit05 - 1.14) < 1e-12 && bui.sigTier.includes("0.01"));

// Harris-Boyd: one constant subgroup partitions (sdRatio null = infinite),
// and tiny-scale subgroups are not rejected by an absolute pivot.
const hb = computeClsiC28PartitionHarris({ x: [10, 10, 10, 10, 10], y: [15, 15.3, 14.8, 15.2, 14.9] });
assert.ok(hb.ok && hb.recommendPartition && hb.sdRatio === null);
const hbTiny = computeClsiC28PartitionHarris({ x: [10, 10.2, 9.8, 10.1, 9.9].map((v) => v * 1e-13), y: [15, 15.3, 14.8, 15.2, 14.9].map((v) => v * 1e-13) });
assert.ok(hbTiny.ok && hbTiny.recommendPartition);

// Cyclosporine: extreme C2 scaling carries a warning row.
const csa = computeCsaC2AbsorptionAdj({ currentDailyMg: 400, currentC2NgMl: 1, targetC2NgMl: 1500 });
assert.ok(csa.ok && csa.tableData.rows.some((r) => r[0] === "Warning"));

// Single-cell: fractional counts rejected; load volume matches whole cells.
assert.ok(!computeScMultipletRate({ cellsLoaded: 10000.5 }).ok);
assert.ok(!computeScSequencingReadsBudget({ nCells: 6000.5 }).ok);
const load = computeScTargetLoadCells({ targetRecovered: 6001, captureEfficiency: 0.6, stockConcPerUl: 1000 });
assert.ok(load.ok && load.cellsToLoad === 10002 && Math.abs(load.stockVolUl - 10.002) < 1e-9);

// EP32: scaled squares — neither overflow nor underflow false-zero.
const epBig = computeClsiEp32MetrologicalTrace({ uCalPct: 1e200, uBiasPct: 1e200, uRwPct: 1e200 });
assert.ok(epBig.ok && Math.abs(epBig.uCombinedPct / 1e200 - Math.sqrt(3)) < 1e-12 && !epBig.pass);
const epSmall = computeClsiEp32MetrologicalTrace({ uCalPct: 1e-200, uBiasPct: 1e-200, uRwPct: 1e-200 });
assert.ok(epSmall.ok && epSmall.pass && Math.abs(epSmall.shareCalPct - 100 / 3) < 1e-9);

// Heparin: rounding never zeroes a dose, clamps to a stopped infusion, or
// silently erases a titration adjustment.
assert.ok(!computeUfhBolusInfusion({ weightKg: 0.4 }).ok);
assert.ok(!computeLmwhEnoxaparinRenal({ weightKg: 4, crclMlMin: 25 }).ok);
assert.ok(!computeUfhAntiXaTitration({ antiXaIUml: 1.0, currentRateUnitsHr: 100, weightKg: 70 }).ok);
assert.ok(!computeUfhAntiXaTitration({ antiXaIUml: 0.25, currentRateUnitsHr: 1250, weightKg: 10 }).ok);

// Sn/Qn: correction factors unshifted; Sn himed includes the self-distance.
// n=5, 0..4: lomed(himed)=1, c5=1.351; Qn k-th diff=1, d5=0.844.
const sn5 = computeSnQnRousseeuwScale({ values: [0, 1, 2, 3, 4] });
assert.ok(sn5.ok && Math.abs(sn5.sn - 1.6112026) < 1e-9 && Math.abs(sn5.qn - 1.87295416) < 1e-9);
// n=4, 0..3: c4=0.954, d4=0.512.
const sn4 = computeSnQnRousseeuwScale({ values: [0, 1, 2, 3] });
assert.ok(sn4.ok && Math.abs(sn4.sn - 1.1377404) < 1e-9 && Math.abs(sn4.qn - 1.13619968) < 1e-9);

// Yeast: 2 PD / 0 NPD is not "Linked"; all-NPD Perkins 300 cM flagged.
const tetSmall = computeTetradMapDistance({ pd: 2, npd: 0, t: 0 });
assert.ok(tetSmall.ok && !tetSmall.linkageNote.startsWith("Linked"));
const tetNpd = computeTetradMapDistance({ pd: 0, npd: 10, t: 0 });
assert.ok(tetNpd.ok && tetNpd.mapDistanceCm === 300 && tetNpd.linkageNote.includes("> 50"));

// Phage: fractional plaque/host counts rejected.
assert.ok(!computeLambdaPfuTiter({ plaques: 120.5, dilutionFactor: 1e6 }).ok);
assert.ok(!computeLambdaMoiLysatePrep({ hostCells: 1e9 + 0.5, stockPfuPerMl: 1e9 }).ok);

// Warfarin: INR > 10 escalates guidance; split step cannot exceed the
// weekly dose and the scheduled total is reported.
const warf = computeWarfarinWeeklyAdjPct({ currentWeeklyMg: 35, measuredInr: 12 });
assert.ok(warf.ok && warf.guidance.includes("vitamin K"));
assert.ok(!computeWarfarinSplitDailyRegimen({ weeklyMg: 5, tabletStepMg: 10 }).ok);
const split = computeWarfarinSplitDailyRegimen({ weeklyMg: 35 });
assert.ok(split.ok && split.totalScheduledMg === 35);

console.log("sweep195 c149-151 pins passed.");
