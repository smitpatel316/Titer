// Sweep cycle 189 lane E pins: audit of the merged sweep188 fixes
// (window 898c72f6..8a7fb3ce) for incompleteness / unfixed siblings.
// UNRUN in-lane (code-reading only); gate must execute:
//   node --import tsx tests/sweep189/sweep188-drain-audit.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeBreuschPaganWhite } from "../../src/stats/xy/breusch-pagan-white";
import { computeJarqueBera } from "../../src/stats/column/jarque-bera-normality";
import { computeRepeatedMedian } from "../../src/stats/xy/repeated-median-regression";
import { computeDeseqSizeFactors } from "../../src/stats/column/deseq-median-ratio";
import { computeIfcc, computeEstimatedAverageGlucose } from "../../src/lib/hba1c-eag-gmi-calc";
import { computeExosomeRecovery } from "../../src/lib/exosome-isolation-yield-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// E1 (Medium): sweep188 standardized the BP/White auxiliary regression
// but the primary fit still uses raw sums: x scaled by 1e200 makes
// sxx overflow to Infinity (slope NaN), x scaled by 1e-200 makes sxx
// underflow to 0 ("x must vary"), although LM is scale-invariant.
check("breusch-pagan-white: x-scale invariance at extreme scales", () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const y = [1.1, 1.8, 3.3, 3.6, 5.5, 5.4, 7.7, 7.2, 9.9, 9];
  const base = computeBreuschPaganWhite({ x, y });
  assert.ok(base.ok);
  for (const variant of [
    { x: x.map((v) => v * 1e200), y },
    { x: x.map((v) => v * 1e-200), y },
  ]) {
    const r = computeBreuschPaganWhite(variant);
    assert.ok(r.ok, "scaled-x variant computes");
    assert.ok(Math.abs(r.bpLm - base.bpLm) < 1e-4, `bpLm ${r.bpLm} vs ${base.bpLm}`);
    assert.ok(Math.abs(r.whiteLm - base.whiteLm) < 1e-4, `whiteLm ${r.whiteLm} vs ${base.whiteLm}`);
  }
});

// E2 (Low): Jarque-Bera got the header-swallow fix in the same lane
// but no scale handling: JB is scale-invariant, yet values ~1e200
// overflow m2 and values ~1e-200 underflow it to "must vary".
check("jarque-bera: scale invariance at extreme scales", () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 20];
  const base = computeJarqueBera({ values });
  assert.ok(base.ok);
  for (const k of [1e200, 1e-200]) {
    const r = computeJarqueBera({ values: values.map((v) => v * k) });
    assert.ok(r.ok, `scale ${k} computes`);
    assert.ok(Math.abs(r.jb - base.jb) < 1e-6, `jb ${r.jb} vs ${base.jb}`);
  }
});

// E3 (Low): repeated-median rescaling forms yScale/xScale, which
// overflows to Infinity when x ~1e-300 and y ~1e300; slope 0 then
// becomes 0 * Infinity = NaN and the fit errors instead of returning
// slope 0 / intercept 1e300.
check("repeated-median: extreme x/y scale ratio with zero slope", () => {
  const r = computeRepeatedMedian({
    x: [1e-300, 2e-300, 3e-300, 4e-300],
    y: [1e300, 1e300, 1e300, 1e300],
  });
  assert.ok(r.ok, "zero-slope extreme-ratio fit computes");
  assert.equal(r.slope, 0);
  assert.equal(r.olsSlope, 0);
  assert.ok(Math.abs(r.intercept / 1e300 - 1) < 1e-12);
});

// E4 (Low): DESeq median averages the two middle ratios as (a+b)/2,
// which overflows when both are ~1e308 (Huber/repeated-median medians
// already halve first). Size factor 1e308 is representable and the
// normalized totals are 4 per sample.
check("deseq: even-count median of huge ratios does not overflow", () => {
  const row = [1e308, 1e308, 1e-308, 1e-308];
  const r = computeDeseqSizeFactors({ counts: [row, row, row, row] });
  assert.ok(r.ok, "huge-ratio matrix computes");
  assert.equal(r.sizeFactors[0], 1e308);
  assert.ok(Math.abs(r.normalizedTotals[0] - 4) < 1e-9);
});

// E5 (Low): HbA1c eAG positivity was guarded in sweep188, but the
// sibling IFCC conversion still accepts HbA1c below 2.15% and returns
// a negative mmol/mol.
check("hba1c ifcc: negative IFCC result refused", () => {
  assert.ok(!computeIfcc({ hba1cPct: 1 }).ok);
  const ok = computeIfcc({ hba1cPct: 7 });
  assert.ok(ok.ok && Math.abs(ok.ifccMmolMol - 53) < 0.1);
});

// E6 (Low): display-zeroing was fixed in 5 dialogs, but sibling
// tables/dialogs in the same batches still render small nonzero
// results as zero (eAG 0.37 mg/dL -> "0 mg/dL", exosome recovery
// 0.004% -> "0.0%", DESeq totals, PET SUV/SUL, FRAP, calcium,
// solvent %PDE, TDI coverage).
check("display-zeroing siblings in sweep188 batches", () => {
  const eag = computeEstimatedAverageGlucose({ hba1cPct: 1.64 });
  assert.ok(eag.ok && eag.eagMgDl > 0 && eag.eagMgDl < 0.5);
  assert.ok(!String(eag.tableData.rows[0][1]).startsWith("0 mg/dL"), String(eag.tableData.rows[0][1]));
  const rec = computeExosomeRecovery({ recoveredParticles: 4e6 });
  assert.ok(rec.ok && rec.recoveryPct > 0 && rec.recoveryPct < 0.05);
  assert.ok(!String(rec.tableData.rows[0][1]).startsWith("0.0%"), String(rec.tableData.rows[0][1]));
  const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const banned: [string, string][] = [
    ["src/lib/hba1c-eag-gmi-calc.ts", "eagMgDl.toFixed(0)"],
    ["src/lib/hba1c-eag-gmi-calc.ts", "ifccMmolMol.toFixed(0)"],
    ["src/components/hba1c-eag-gmi-dialog.tsx", "eagMgDl.toFixed(0)"],
    ["src/components/hba1c-eag-gmi-dialog.tsx", "ifccMmolMol.toFixed(0)"],
    ["src/lib/pet-suv-percist-calc.ts", "suv.toFixed(2)"],
    ["src/lib/pet-suv-percist-calc.ts", "sul.toFixed(2)"],
    ["src/lib/pet-suv-percist-calc.ts", "threshold.toFixed(2)"],
    ["src/components/pet-suv-percist-dialog.tsx", "suv.toFixed(2)"],
    ["src/stats/column/deseq-median-ratio.ts", "v.toFixed(3)"],
    ["src/stats/column/deseq-median-ratio.ts", "v.toFixed(0)"],
    ["src/lib/exosome-isolation-yield-calc.ts", "recoveryPct.toFixed(1)"],
    ["src/lib/frap-recovery-diffusion-calc.ts", "mobilePct.toFixed(1)"],
    ["src/lib/frap-recovery-diffusion-calc.ts", "fluorescence.toFixed(2)"],
    ["src/lib/calcium-imaging-dff-calc.ts", "dff.toFixed(3)"],
    ["src/lib/calcium-imaging-dff-calc.ts", "snr.toFixed(2)"],
    ["src/lib/residual-solvent-pde-limit-calc.ts", "pctPde.toFixed(1)"],
    ["src/stats/grouped/total-deviation-index.ts", "coverage.toFixed(3)"],
  ];
  for (const [file, needle] of banned) {
    assert.ok(!src(file).includes(needle), `${file} still display-zeroes via ${needle}`);
  }
});

console.log(`${passed}/6 sweep189 sweep188-drain-audit checks passed.`);
