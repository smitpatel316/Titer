// Sweep 188 lane E pins — UNRUN (code-reading lane; gate must execute:
//   node --import tsx tests/sweep188/lab-e.ts).
// Batches 108-111 new lab + sweep186/187 drain siblings.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeQ3dExposure } from "../../src/lib/ich-q3d-elemental-pde-calc";
import { computePressureHoldLeak, computeBubblePoint } from "../../src/lib/filter-integrity-test-calc";
import { computeHer2Ratio, computeHer2CopyBand, computeAmplifiedFraction } from "../../src/lib/her2-fish-ratio-calc";
import { computeMaco } from "../../src/lib/cleaning-validation-maco-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); passed++; console.log(`ok ${passed} - ${name}`); }

// Zero is a valid measurement, not an error.
check("zero Q3D exposure / pressure-hold decay / HER2 signals accepted", () => {
  const q = computeQ3dExposure({ concentrationPpm: 0 });
  assert.ok(q.ok && q.exposureUgDay === 0 && q.pctPde === 0);
  const p = computePressureHoldLeak({ decayMbarMin: 0 });
  assert.ok(p.ok && p.leakMlMin === 0);
  const h = computeHer2Ratio({ her2PerCell: 0 });
  assert.ok(h.ok && h.ratio === 0 && h.group.startsWith("Group 5"));
  assert.ok(computeHer2CopyBand({ her2PerCell: 0 }).ok);
  assert.equal(computeQ3dExposure({ concentrationPpm: -1 }).ok, false);
  assert.equal(computePressureHoldLeak({ decayMbarMin: -1 }).ok, false);
});

// Cell counts are whole numbers.
check("HER2 amplified fraction rejects fractional cells", () => {
  assert.equal(computeAmplifiedFraction({ amplifiedCells: 2.5, cellsCounted: 20 }).ok, false);
  assert.equal(computeAmplifiedFraction({ amplifiedCells: 15, cellsCounted: 20.5 }).ok, false);
  const r = computeAmplifiedFraction({ amplifiedCells: 1, cellsCounted: 300 });
  assert.ok(r.ok && Math.abs(r.pctAmplified - 1 / 3) < 1e-9);
  const rCell = r.ok ? String(r.tableData.rows[0][1] ?? "") : "";
  assert.ok(rCell.includes("0.3333"), rCell);
});

// Display zeroing (sweep186 MABEL sibling): small-but-nonzero results
// must not render as 0 in dialogs or inserted tables.
check("small results do not display as zero", () => {
  const m = computeMaco({ nextBatchKg: 0.001 }); // 0.02 mg with defaults
  assert.ok(m.ok && String(m.tableData.rows[0][1] ?? "").includes("0.02000"));
  const b = computeBubblePoint({ poreUm: 100000 }); // ~2.9e-5 bar
  const bCell = b.ok ? String(b.tableData.rows[0][1] ?? "") : "";
  assert.ok(bCell.includes("0.00002912"), bCell);
  for (const f of ["cleaning-validation-maco-dialog", "ich-q3d-elemental-pde-dialog",
    "filter-integrity-test-dialog", "egfr-ckdepi-dialog", "her2-fish-ratio-dialog"]) {
    const src = readFileSync(new URL(`../../src/components/${f}.tsx`, import.meta.url), "utf8");
    assert.ok(!/\.toFixed\(0\)/.test(src), `${f} still zero-rounds a result`);
    assert.ok(src.includes("toPrecision(4)"), `${f} missing toPrecision display`);
  }
});
console.log(`${passed} sweep188 lane-E checks passed`);
