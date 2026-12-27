// Sweep 181 Lane B pins (UNRUN — code-reading cycle; do not claim executed).
import assert from "node:assert/strict";
import { compareRocDeLong } from "../../src/stats/column/delong-roc-compare";
import { fitGpdPwm } from "../../src/stats/column/extreme-value-gpd-suite";
import { analyzeCalibrationBrier } from "../../src/stats/column/calibration-brier-suite";
import { computeVarianceHomogeneity } from "../../src/stats/column/variance-homogeneity";
import { runAncovaSuite } from "../../src/stats/column/ancova-suite";
import { runRmSphericitySuite } from "../../src/stats/column/rm-sphericity-suite";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("DeLong complete separation opposite directions: z=+/-Inf, p=0 (not z=0, p=1)", () => {
  const rows = [
    ...[10, 11, 12, 13, 14].map((v) => ({ label: 1 as const, scoreA: v, scoreB: v - 10 })),
    ...[0, 1, 2, 3, 4].map((v) => ({ label: 0 as const, scoreA: v, scoreB: v + 10 })),
  ];
  const res = compareRocDeLong(rows);
  assert.ok(res.ok && res.aucA === 1 && res.aucB === 0 && res.seDiff === 0);
  assert.equal(res.zStat, Infinity);
  assert.equal(res.pValue, 0);
  const rev = compareRocDeLong(rows.map((r) => ({ label: r.label, scoreA: r.scoreB, scoreB: r.scoreA })));
  assert.ok(rev.ok && rev.zStat === -Infinity && rev.pValue === 0);
});

check("GPD exceedanceProb(u) = zeta (continuous from above); below u is NaN, not 1", () => {
  const exceed = Array.from({ length: 20 }, (_, i) => 10 + -5 * Math.log(1 - (i + 0.5) / 20));
  const fit = fitGpdPwm([1, 2, 3, 4, 5, 6, 7, 8, 9, 9.5, ...exceed], 10, 100);
  assert.ok(fit.ok);
  assert.ok(Math.abs(fit.exceedanceProb(10) - fit.zeta) < 1e-12);
  assert.ok(Number.isNaN(fit.exceedanceProb(5)));
  assert.ok(fit.exceedanceProb(15) < fit.zeta);
});

check("Calibration HL with a single distinct risk group: df=0, no fabricated df=1 p-value", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ y: (i % 2) as 0 | 1, p: 0.3 }));
  const res = analyzeCalibrationBrier({ rows });
  assert.ok(res.ok && res.hlDf === 0 && res.pHl === 1);
});

check("Variance homogeneity Levene F is Infinity (not 1e12 sentinel) at zero within-MS", () => {
  const res = computeVarianceHomogeneity([
    { name: "A", values: [0, 2] },
    { name: "B", values: [0, 4] },
  ]);
  assert.ok(res.ok && res.leveneF === Infinity && res.leveneP === 0);
});

check("ANCOVA/RM pairwise t keeps sign at zero SE (negative diff => -Infinity)", () => {
  const anc = runAncovaSuite([
    { name: "A", points: [0, 1, 2].map((x) => ({ x, y: x })) },
    { name: "B", points: [0, 1, 2].map((x) => ({ x, y: x + 10 })) },
  ]);
  assert.ok(!("error" in anc) && anc.pairwise[0].diff < 0 && anc.pairwise[0].t === -Infinity);
  const rm = runRmSphericitySuite([[0, 10, 20], [1, 11, 21], [2, 12, 22]]);
  assert.ok(!("error" in rm) && rm.pairwise[0].meanDiff < 0 && rm.pairwise[0].t === -Infinity);
});

console.log(`sweep181 stats-b: ${passed}/5 checks passed`);
