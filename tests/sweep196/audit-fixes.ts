// Sweep196 pins: Batches 159-170 audit (hub 588 -> 636) + CodeRabbit
// findings on PR #945 addressed in the 2.45.0 drain.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeHenzeZirklerNormality } from "../../src/stats/column/henze-zirkler-normality";
import { computeRoystonMvnNormality } from "../../src/stats/column/royston-mvn-normality";
import { computeBuishandRangeChangepoint } from "../../src/stats/column/buishand-range-changepoint";
import { computeClsiC28PartitionHarris } from "../../src/stats/column/clsi-c28-partition-harris";
import { computeCsaC2AbsorptionAdj } from "../../src/lib/cyclosporine-c0-c2-pk-calc";
import { computeUfhAntiXaTitration } from "../../src/lib/heparin-anti-xa-dosing-calc";
import { computeScTargetLoadCells } from "../../src/lib/single-cell-multiplet-poisson-calc";
import { computeTetradMapDistance } from "../../src/lib/yeast-tetrad-dissection-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok   ${name}`);
}

check("Henze-Zirkler scale-invariant at 1e200/1e-200 (no false zero-variance)", () => {
  const m = [[1,2],[2,1],[3,4],[4,3],[5,6],[6,5],[7,8],[8,7],[2,3],[5,4]];
  const base = computeHenzeZirklerNormality({ matrix: m });
  assert.ok(base.ok);
  for (const s of [1e200, 1e-200, 1e150]) {
    const r = computeHenzeZirklerNormality({ matrix: m.map((row) => row.map((v) => v * s)) });
    assert.ok(r.ok, `scale ${s}`);
    assert.ok(Math.abs(r.hzStat - base.hzStat) < 1e-9, `${r.hzStat} vs ${base.hzStat}`);
  }
});

check("Royston scale-invariant; correlation not fabricated 0 at 1e150", () => {
  const m = [[1,2],[2,1],[3,4],[4,3],[5,6],[6,5],[7,8],[8,7],[2,3],[5,4]];
  const base = computeRoystonMvnNormality({ matrix: m });
  assert.ok(base.ok && base.effDf < 2);
  for (const s of [1e200, 1e-200, 1e150]) {
    const r = computeRoystonMvnNormality({ matrix: m.map((row) => row.map((v) => v * s)) });
    assert.ok(r.ok, `scale ${s}`);
    assert.ok(Math.abs(r.hStat - base.hStat) < 1e-9);
    assert.ok(Math.abs(r.effDf - base.effDf) < 1e-9);
  }
});

check("Buishand Q scale-invariant at 1e-161/1e200 (CodeRabbit #945)", () => {
  const b = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0];
  const base = computeBuishandRangeChangepoint({ values: b });
  assert.ok(base.ok);
  for (const s of [1e-161, 1e200]) {
    const r = computeBuishandRangeChangepoint({ values: b.map((v) => v * s) });
    assert.ok(r.ok && Math.abs(r.qStat - base.qStat) < 1e-12 && r.sigTier === base.sigTier);
  }
});

check("Harris-Boyd scale-invariant; constant subgroups detected (CodeRabbit #945)", () => {
  const x = [-2, -1, 0, 1, 2];
  const y = x.map((v) => v * 1.49);
  for (const s of [1, 21e-163, 1e200]) {
    const r = computeClsiC28PartitionHarris({ x: x.map((v) => v * s), y: y.map((v) => v * s) });
    assert.ok(r.ok && r.sdRatio !== null && Math.abs(r.sdRatio - 1.49) < 1e-9 && !r.recommendPartition);
  }
  assert.equal(computeClsiC28PartitionHarris({ x: [5,5,5,5,5], y: [5,5,5,5,5] }).ok, false);
  const one = computeClsiC28PartitionHarris({ x: [5,5,5,5,5], y: [1,2,3,4,5] });
  assert.ok(one.ok && one.sdRatio === null && one.recommendPartition);
});

check("Cyclosporine warning is a result field, not only a table row", () => {
  const r = computeCsaC2AbsorptionAdj({ currentDailyMg: 400, currentC2NgMl: 1, targetC2NgMl: 1500 });
  assert.ok(r.ok && r.warning !== null && r.tableData.rows.some((row) => row[1] === r.warning));
  const calm = computeCsaC2AbsorptionAdj({ currentDailyMg: 400, currentC2NgMl: 1000, targetC2NgMl: 1100 });
  assert.ok(calm.ok && calm.warning === null);
});

check("Heparin: positive rate rounding to zero is not an excessive decrease", () => {
  const r = computeUfhAntiXaTitration({ antiXaIUml: 0.25, currentRateUnitsHr: 20, weightKg: 1 });
  assert.ok(!r.ok && r.error.includes("rounding"));
  const dec = computeUfhAntiXaTitration({ antiXaIUml: 1.5, currentRateUnitsHr: 100, weightKg: 100 });
  assert.ok(!dec.ok && dec.error.includes("decrease"));
});

check("Single-cell exact quotient does not ceil up on FP noise", () => {
  const a = computeScTargetLoadCells({ targetRecovered: 21, captureEfficiency: 0.7, stockConcPerUl: 100 });
  assert.ok(a.ok && a.cellsToLoad === 30);
  const b = computeScTargetLoadCells({ targetRecovered: 22, captureEfficiency: 0.7, stockConcPerUl: 100 });
  assert.ok(b.ok && b.cellsToLoad === 32);
});

check("Yeast >50 cM warning applies even when linked", () => {
  const r = computeTetradMapDistance({ pd: 300, npd: 100, t: 0 });
  assert.ok(r.ok && r.linkageNote.includes("Linked") && r.linkageNote.includes("> 50 cM"));
});

check("phage packaging dialog takes total PFU, not the PFU/mL titer", () => {
  const src = readFileSync(new URL("../../src/components/phage-lambda-packaging-dialog.tsx", import.meta.url), "utf8");
  assert.ok(src.includes("lam-total-pfu"));
  assert.ok(!src.includes("totalPfu: pfuRes.pfuPerMl"));
});

console.log(`${passed} sweep196 audit-fixes checks passed.`);
