// Sweep 183 Lane B pins (UNRUN — code-reading cycle; do not claim executed).
import assert from "node:assert/strict";
import { computeMantelTest } from "../../src/stats/multiple/mantel-matrix-test";
import { analyzeCalibrationBrier } from "../../src/stats/column/calibration-brier-suite";
import { fitCoxSchoenfeldTest, type CoxPhRow } from "../../src/stats/survival/cox-ph-schoenfeld-test";
import { fitOrdinalLogistic } from "../../src/stats/xy/ordinal-logistic-suite";
import { fitBetaRegression } from "../../src/stats/xy/beta-regression-suite";
import { fitFirthLogistic } from "../../src/stats/xy/firth-logistic-suite";
import { analyzePermanova } from "../../src/stats/multiple/permanova-distance-suite";
import { analyzeCompositionalClr } from "../../src/stats/multiple/compositional-clr-suite";
import { computeVarianceHomogeneity } from "../../src/stats/column/variance-homogeneity";
import { fitWeibullReliability } from "../../src/stats/survival/weibull-aft-reliability";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Mantel Pearson is scale-invariant at 1e200 / 1e-200 (no silent r=0)", () => {
  const A = [[0, 1, 4, 5, 9], [1, 0, 3, 4, 8], [4, 3, 0, 1, 5], [5, 4, 1, 0, 4], [9, 8, 5, 4, 0]];
  const scale = (m: number[][], s: number) => m.map((row) => row.map((v) => v * s));
  const huge = computeMantelTest(scale(A, 1e200), A, { permutations: 99, seed: 42 });
  assert.ok(huge.ok && Math.abs(huge.r - 1) < 1e-12, JSON.stringify(huge));
  const tiny = computeMantelTest(scale(A, 1e-200), scale(A, 1e-200), { permutations: 99, seed: 42 });
  assert.ok(tiny.ok && Math.abs(tiny.r - 1) < 1e-12, JSON.stringify(tiny));
  // Work cap: 400x400 x 999 permutations refuses instead of freezing.
  const n = 400;
  const big = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0 : i + j + 1)),
  );
  assert.equal(computeMantelTest(big, big, { permutations: 999 }).ok, false);
});

check("Calibration: all-extreme wrong predictions give Spiegel z=+Inf/p=0, HL chi2=Inf, CITL flagged", () => {
  const wrong = analyzeCalibrationBrier({
    rows: [
      ...Array.from({ length: 5 }, () => ({ y: 1 as const, p: 0 })),
      ...Array.from({ length: 5 }, () => ({ y: 0 as const, p: 1 })),
    ],
  });
  assert.ok(wrong.ok);
  assert.equal(wrong.zSpiegel, Infinity);
  assert.equal(wrong.pSpiegel, 0);
  assert.equal(wrong.calibrated, false);
  const hl = analyzeCalibrationBrier({
    rows: [
      ...Array.from({ length: 5 }, () => ({ y: 1 as const, p: 0 })),
      ...Array.from({ length: 5 }, () => ({ y: 0 as const, p: 0 })),
      ...Array.from({ length: 5 }, () => ({ y: 1 as const, p: 0.5 })),
      ...Array.from({ length: 5 }, () => ({ y: 0 as const, p: 0.5 })),
    ],
    nBins: 5,
  });
  assert.ok(hl.ok && hl.hlChiSq === Infinity && hl.calibrated === false);
  const citl = analyzeCalibrationBrier({
    rows: [
      ...Array.from({ length: 5 }, () => ({ y: 1 as const, p: 0 })),
      ...Array.from({ length: 5 }, () => ({ y: 0 as const, p: 0 })),
    ],
  });
  assert.ok(citl.ok && citl.citlConverged === false);
});

check("Cox separation is refused; per-unit HR is capped finite at tiny x scale", () => {
  const separated: CoxPhRow[] = [
    { time: 1, event: 1, x: 1 }, { time: 2, event: 1, x: 1 },
    { time: 3, event: 1, x: 1 }, { time: 4, event: 1, x: 1 },
    { time: 5, event: 1, x: 1 }, { time: 10, event: 0, x: 0 },
    { time: 11, event: 0, x: 0 }, { time: 12, event: 0, x: 0 },
  ];
  assert.equal(fitCoxSchoenfeldTest(separated).ok, false);
  const base: CoxPhRow[] = [
    { time: 2, event: 1, x: 1 }, { time: 4, event: 1, x: 1 },
    { time: 5, event: 1, x: 0 }, { time: 6, event: 1, x: 1 },
    { time: 8, event: 1, x: 1 }, { time: 10, event: 0, x: 1 },
    { time: 12, event: 1, x: 0 }, { time: 15, event: 1, x: 0 },
    { time: 18, event: 1, x: 1 }, { time: 22, event: 1, x: 0 },
    { time: 26, event: 0, x: 0 }, { time: 30, event: 1, x: 0 },
  ];
  const tiny = fitCoxSchoenfeldTest(base.map((r) => ({ ...r, x: r.x * 1e-9 })));
  assert.ok(tiny.ok);
  assert.ok(Number.isFinite(tiny.hr) && tiny.hr <= Math.exp(50));
  assert.ok(tiny.hrCiLow <= tiny.hr && tiny.hr <= tiny.hrCiHigh);
});

check("Ordinal/beta/Firth standardize at 1e-13 x scale (no absolute sx floor)", () => {
  const ordX = [
    0.0, 0.0, 0.0, 0.5, 0.5, 0.5, 1.0, 1.0, 1.0, 1.5, 1.5, 1.5,
    2.0, 2.0, 2.0, 2.5, 2.5, 2.5, 3.0, 3.0, 3.0, 3.5, 3.5, 3.5,
    4.0, 4.0, 4.0, 4.5, 4.5, 4.5, 5.0, 5.0, 5.0, 5.5, 5.5, 5.5,
  ];
  const ordY = [
    0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1,
    0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2,
    1, 1, 2, 1, 2, 2, 1, 2, 2, 2, 2, 2,
  ];
  const ordBase = fitOrdinalLogistic(ordX, ordY);
  const ordTiny = fitOrdinalLogistic(ordX.map((x) => x * 1e-13), ordY);
  assert.ok(ordBase.ok && ordTiny.ok);
  assert.ok(Math.abs(ordTiny.zStat - ordBase.zStat) <= 0.01 * Math.abs(ordBase.zStat));

  const betaX = [-2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5];
  const betaY = betaX.map((x, i) => {
    const eta = -0.3 + 1.05 * x + (i % 2 === 0 ? 0.05 : -0.05);
    return 1 / (1 + Math.exp(-eta));
  });
  const betaBase = fitBetaRegression(betaX, betaY);
  const betaTiny = fitBetaRegression(betaX.map((x) => x * 1e-13), betaY);
  assert.ok(betaBase.ok && betaTiny.ok);
  assert.ok(Math.abs(betaTiny.zB1 - betaBase.zB1) <= 0.01 * Math.abs(betaBase.zB1));
  assert.ok(Math.abs(betaTiny.phi - betaBase.phi) <= 0.01 * betaBase.phi);

  const firthX = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const firthY = [0, 0, 0, 1, 0, 1, 1, 0, 1, 1];
  const firthBase = fitFirthLogistic(firthX, firthY);
  const firthTiny = fitFirthLogistic(firthX.map((x) => x * 1e-14), firthY);
  assert.ok(firthBase.ok && firthTiny.ok);
  assert.ok(Math.abs(firthTiny.zB1 - firthBase.zB1) <= 0.01 * Math.abs(firthBase.zB1));
  assert.ok(
    Math.abs(firthTiny.seB1 * 1e-14 - firthBase.seB1) <= 0.01 * firthBase.seB1,
    `se ${firthBase.seB1} vs scaled ${firthTiny.seB1 * 1e-14}`,
  );
});

check("PERMANOVA F/R2 are scale-invariant at 1e200 and 1e-200", () => {
  for (const s of [1e200, 1e-200]) {
    const res = analyzePermanova({
      samples: [
        { group: "A", values: [1 * s] },
        { group: "A", values: [2 * s] },
        { group: "B", values: [10 * s] },
        { group: "B", values: [11 * s] },
      ],
      metric: "euclidean",
      nPerm: 99,
    });
    assert.ok(res.ok, JSON.stringify(res));
    assert.ok(Math.abs(res.pseudoF - 162) < 1e-6, `F=${res.pseudoF} at scale ${s}`);
    assert.ok(Math.abs(res.r2 - 81 / 82) < 1e-9, `R2=${res.r2} at scale ${s}`);
    assert.ok(res.pValue >= 0 && res.pValue <= 1);
  }
});

check("Compositional CLR stays finite with a subnormal part and a zero", () => {
  const res = analyzeCompositionalClr({ matrix: [[1, 5e-324, 0], [1, 2, 3]] });
  assert.ok(res.ok);
  assert.ok(res.clrMatrix.flat().every((v) => Number.isFinite(v)));
});

check("Variance homogeneity table shows infinity symbol, not 'Infinity'", () => {
  const res = computeVarianceHomogeneity([
    { name: "A", values: [0, 2] },
    { name: "B", values: [0, 4] },
  ]);
  assert.ok(res.ok && res.leveneF === Infinity);
  const text = res.tableData.rows.flat().join(" ");
  assert.ok(text.includes("∞") && !text.includes("Infinity"), text);
});

check("Weibull fit at t ~ 1e308 gives finite LRT/p (no sum overflow)", () => {
  const rows = [0.9, 0.95, 1.0, 1.05, 1.1, 1.15].map((f) => ({
    time: f * 1e308,
    event: 1 as const,
  }));
  const res = fitWeibullReliability(rows);
  assert.ok(res.ok, JSON.stringify(res));
  assert.ok(Number.isFinite(res.lrtStat) && res.pLrtExp >= 0 && res.pLrtExp <= 1);
  assert.ok(Number.isFinite(res.llExp) && Number.isFinite(res.llWeibull));
});

console.log(`sweep183 stats-b: ${passed}/8 checks passed`);
