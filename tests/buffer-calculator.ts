import assert from "node:assert/strict";
import { computeBufferRecipe } from "../src/lib/buffer-calculator";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("computes exact 1:1 acid/base ratio when pH equals pKa", () => {
  const res = computeBufferRecipe({
    presetId: "hepes",
    targetPh: 7.48,
    volumeMl: 1000,
    concentrationMm: 100,
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.ratioBaseToAcid - 1) < 1e-9);
  assert.ok(Math.abs(res.acidMm - 50) < 1e-9);
  assert.ok(Math.abs(res.baseMm - 50) < 1e-9);
  assert.ok(Math.abs(res.acidMassG - 0.05 * 238.3) < 1e-6);
  assert.ok(Math.abs(res.baseMassG - 0.05 * 260.29) < 1e-6);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.table.columns.length, 5);
  assert.equal(res.table.rows.length, 2);
});

check("warns when target pH is >1 unit from pKa and refuses invalid inputs", () => {
  const warn = computeBufferRecipe({
    presetId: "tris",
    targetPh: 6.5,
    volumeMl: 500,
    concentrationMm: 50,
  });
  assert.ok(!("error" in warn));
  assert.ok(warn.warnings.some((w) => w.includes("1.0 unit from pKa")));

  assert.ok(
    "error" in
      computeBufferRecipe({ presetId: "unknown", targetPh: 7, volumeMl: 500, concentrationMm: 50 }),
  );
  assert.ok(
    "error" in
      computeBufferRecipe({ presetId: "tris", targetPh: 15, volumeMl: 500, concentrationMm: 50 }),
  );
  assert.ok(
    "error" in
      computeBufferRecipe({ presetId: "tris", targetPh: 7.5, volumeMl: 0, concentrationMm: 50 }),
  );
});

console.log(`\n${passed}/2 checks passed.`);
