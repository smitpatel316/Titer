import assert from "node:assert/strict";
import { analyzeProteinAssay } from "../src/lib/protein-assay";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("linear standard curve recovers exact concentrations, dilution, and flags above-range", () => {
  const standards = [
    { concentration: 0, od: 0.1 },
    { concentration: 100, od: 0.2 },
    { concentration: 200, od: 0.3 },
    { concentration: 400, od: 0.5 },
    { concentration: 800, od: 0.9 },
  ];
  const unknowns = [
    { name: "S1", od: 0.4, dilutionFactor: 2 },
    { name: "S2", od: 1.2, dilutionFactor: 1 },
  ];
  const res = analyzeProteinAssay(standards, unknowns, { model: "linear", subtractBlank: true });
  assert.ok(!("error" in res));
  assert.ok(res.rSquared > 0.99999);
  assert.ok(Math.abs(res.blankMean - 0.1) < 1e-9);
  assert.ok(Math.abs((res.samples[0]!.rawConc ?? 0) - 300) < 1e-6);
  assert.ok(Math.abs((res.samples[0]!.finalConc ?? 0) - 600) < 1e-6);
  assert.equal(res.samples[0]!.flag, "ok");
  assert.equal(res.samples[1]!.flag, "above-range");
  assert.equal(res.table.columns.length, 7);
});

check("quadratic fit recovers curved standards and refuses insufficient points", () => {
  const standards = [0, 100, 200, 400, 600].map((c) => ({
    concentration: c,
    od: 0.05 + 0.002 * c - 1e-6 * c * c,
  }));
  const res = analyzeProteinAssay(
    standards,
    [{ name: "Q1", od: 0.05 + 0.002 * 300 - 1e-6 * 90000 }],
    { model: "quadratic", subtractBlank: true },
  );
  assert.ok(!("error" in res));
  assert.ok(res.rSquared > 0.99999);
  assert.ok(Math.abs((res.samples[0]!.rawConc ?? 0) - 300) < 1e-4);

  assert.ok("error" in analyzeProteinAssay(standards.slice(0, 3), [], { model: "quadratic" }));
  assert.ok("error" in analyzeProteinAssay([{ concentration: -5, od: 0.1 }, ...standards.slice(1)], []));
});

console.log(`\n${passed}/2 checks passed.`);
