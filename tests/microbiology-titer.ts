import assert from "node:assert/strict";
import {
  computeCfuTiter,
  computeMoiPlan,
  computeReedMuenchTcid50,
} from "../src/lib/microbiology-titer";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("FDA BAM weighted CFU/mL computes exact titer and flags TFTC/TNTC", () => {
  const res = computeCfuTiter([
    { dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 185 },
    { dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 195 },
    { dilutionFactor: 1e-5, volumePlatedMl: 0.1, colonies: 20 },
  ]);
  assert.ok(!("error" in res));
  // Countable plates only (sweep 179 B9): TFTC 20-colony plate excluded,
  // sumCol = 380, sumVolDil = 2e-5 -> 1.9e7 CFU/mL
  assert.ok(Math.abs(res.weightedCfuPerMl - 380 / 2e-5) < 1);
  assert.equal(res.countablePlates, 2);
  assert.ok(res.warnings.some((w) => w.includes("TFTC")));
});

check("Reed-Muench TCID50/mL and MOI plan compute exact values and reject invalid ranges", () => {
  const rm = computeReedMuenchTcid50(
    [
      { log10Dilution: -1, positive: 8, total: 8 },
      { log10Dilution: -2, positive: 8, total: 8 },
      { log10Dilution: -3, positive: 6, total: 8 },
      { log10Dilution: -4, positive: 2, total: 8 },
      { log10Dilution: -5, positive: 0, total: 8 },
    ],
    0.1,
  );
  assert.ok(!("error" in rm));
  assert.ok(Math.abs(rm.log10Tcid50PerInoculum - -3.5) < 1e-6);
  assert.ok(rm.tcid50PerMl > 3e4 && rm.tcid50PerMl < 3.3e4);
  assert.ok(Math.abs(rm.estimatedPfuPerMl - 0.69 * rm.tcid50PerMl) < 1e-6);

  const moi = computeMoiPlan({ targetMoi: 0.5, cellCount: 1e6, titerPerMl: 1e8 });
  assert.ok(!("error" in moi));
  assert.ok(Math.abs(moi.volumeUl - 5) < 1e-9);
  assert.ok(Math.abs(moi.infectedPct - (1 - Math.exp(-0.5)) * 100) < 1e-9);

  assert.ok(
    "error" in
      computeReedMuenchTcid50(
        [
          { log10Dilution: -1, positive: 8, total: 8 },
          { log10Dilution: -2, positive: 8, total: 8 },
        ],
        0.1,
      ),
  );
});

console.log(`\n${passed}/2 checks passed.`);
