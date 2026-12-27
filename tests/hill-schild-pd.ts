import assert from "node:assert/strict";
import { computeChengPrusoffKi, fitHillCooperativity, fitSchildRegression } from "../src/stats/xy/hill-schild-pd";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Cheng-Prusoff Ki and Morrison tight-binding correction", () => {
  const cp = computeChengPrusoffKi({ ic50: 100, ligandConc: 10, kd: 10, unit: "nM" });
  assert.ok(!("error" in cp));
  assert.ok(Math.abs(cp.ki - 50) < 1e-9);
  assert.ok(Math.abs(cp.pKi - 7.30103) < 1e-4);

  const tb = computeChengPrusoffKi({ ic50: 100, ligandConc: 10, kd: 10, enzymeConc: 20, unit: "nM" });
  assert.ok(!("error" in tb));
  assert.ok(Math.abs(tb.ic50Effective - 90) < 1e-9);
  assert.ok(Math.abs(tb.ki - 45) < 1e-9);

  assert.ok("error" in computeChengPrusoffKi({ ic50: 10, ligandConc: 10, kd: 10, enzymeConc: 25 }));
});

check("Schild regression recovers exact pA2 = 8.0, slope = 1.0, KB = 10 nM", () => {
  const res = fitSchildRegression([
    { antagonistMolar: 1e-8, doseRatio: 2 },
    { antagonistMolar: 1e-7, doseRatio: 11 },
    { antagonistMolar: 1e-6, doseRatio: 101 },
  ]);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.slope - 1.0) < 1e-9);
  assert.ok(Math.abs((res.pA2 ?? 0) - 8.0) < 1e-9);
  assert.ok(Math.abs(res.kbNanomolar - 10.0) < 1e-6);
  assert.equal(res.consistentWithCompetitive, true);
});

check("Hill cooperativity recovers nH = 2.0 and K0.5 = 10.0", () => {
  const res = fitHillCooperativity([
    { ligandConc: 1, fractionalOccupancy: 1 / 101 },
    { ligandConc: 10, fractionalOccupancy: 0.5 },
    { ligandConc: 100, fractionalOccupancy: 100 / 101 },
  ]);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.hillCoeff - 2.0) < 1e-9);
  assert.ok(Math.abs((res.kHalf ?? 0) - 10.0) < 1e-9);
  assert.equal(res.cooperativity, "Positive cooperativity");
});

check("invalid concentration and DR/occupancy inputs fail loudly", () => {
  assert.ok(
    "error" in
      fitSchildRegression([
        { antagonistMolar: 1e-8, doseRatio: 1 },
        { antagonistMolar: 1e-7, doseRatio: 5 },
        { antagonistMolar: 1e-6, doseRatio: 20 },
      ]),
  );
  assert.ok(
    "error" in
      fitHillCooperativity([
        { ligandConc: 1, fractionalOccupancy: 0 },
        { ligandConc: 10, fractionalOccupancy: 0.5 },
        { ligandConc: 100, fractionalOccupancy: 0.9 },
      ]),
  );
});

check("sweep179 C8/C15/C16: inconclusive verdicts, dropped points, small Ki, bad unit", () => {
  const neg = fitSchildRegression([
    { antagonistMolar: 1e-8, doseRatio: 50 },
    { antagonistMolar: 1e-7, doseRatio: 2 },
    { antagonistMolar: 1e-6, doseRatio: 40 },
  ]);
  assert.ok(!("error" in neg));
  assert.equal(neg.pA2, null);
  assert.ok(neg.verdict.includes("Inconclusive") || neg.verdict.includes("not proof"));
  assert.ok(!neg.table.rows.some((r) => r.includes("Competitive")));

  const dropped = fitSchildRegression([
    { antagonistMolar: 1e-9, doseRatio: 1 },
    { antagonistMolar: 1e-8, doseRatio: 2 },
    { antagonistMolar: 1e-7, doseRatio: 11 },
    { antagonistMolar: 1e-6, doseRatio: 101 },
  ]);
  assert.ok(!("error" in dropped));
  assert.equal(dropped.warnings.length, 1);
  assert.ok(Math.abs((dropped.pA2 ?? 0) - 8) < 1e-9);

  const flat = fitHillCooperativity([
    { ligandConc: 1, fractionalOccupancy: 0.5 },
    { ligandConc: 10, fractionalOccupancy: 0.5 },
    { ligandConc: 100, fractionalOccupancy: 0.5 },
  ]);
  assert.ok(!("error" in flat));
  assert.equal(flat.rSquared, null);
  assert.equal(flat.cooperativity, "Inconclusive (no binding signal)");
  assert.equal(flat.kHalf, null);

  const sat = fitHillCooperativity([
    { ligandConc: 0.1, fractionalOccupancy: 0 },
    { ligandConc: 1, fractionalOccupancy: 1 / 101 },
    { ligandConc: 10, fractionalOccupancy: 0.5 },
    { ligandConc: 100, fractionalOccupancy: 100 / 101 },
    { ligandConc: 1000, fractionalOccupancy: 1 },
  ]);
  assert.ok(!("error" in sat));
  assert.equal(sat.warnings.length, 2);

  const smallKi = computeChengPrusoffKi({ ic50: 0.0008, ligandConc: 10, kd: 10, unit: "nM" });
  assert.ok(!("error" in smallKi));
  assert.ok(smallKi.table.rows.some((r) => String(r[1]).includes("e-")));
  assert.ok("error" in computeChengPrusoffKi({ ic50: 100, ligandConc: 10, kd: 10, unit: "pM" as never }));
});

console.log(`hill-schild-pd: ${passed} passed`);
