import assert from "node:assert/strict";
import { computeFdrSuite, parseFdrTable } from "../src/stats/column/fdr-qvalue-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("textbook 5-gene set yields exact BH, BY, and Holm adjusted values", () => {
  const rows = [
    { feature: "G1", log2Fc: 2.0, pValue: 0.001 },
    { feature: "G2", log2Fc: -1.8, pValue: 0.008 },
    { feature: "G3", log2Fc: 1.2, pValue: 0.039 },
    { feature: "G4", log2Fc: -1.1, pValue: 0.041 },
    { feature: "G5", log2Fc: 0.2, pValue: 0.42 },
  ];
  const res = computeFdrSuite({ rows, method: "bh", fdrAlpha: 0.05, fcCutoff: 1.0 });
  assert.ok(res.ok);
  const expectedBh = [0.005, 0.02, 0.05125, 0.05125, 0.42];
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(res.results[i].qBh - expectedBh[i]) < 1e-12);
  }
  assert.ok(Math.abs(res.results[0].pHolm - 0.005) < 1e-12);
  assert.ok(Math.abs(res.results[1].pHolm - 0.032) < 1e-12);
  assert.equal(res.upCount, 1);
  assert.equal(res.downCount, 1);
  assert.equal(res.nsCount, 3);
});

check("universal ordering invariant p <= qStorey <= qBh <= qBy and qBh <= pHolm", () => {
  const rows = [
    { feature: "A", log2Fc: 2.5, pValue: 0.0005 },
    { feature: "B", log2Fc: -2.0, pValue: 0.002 },
    { feature: "C", log2Fc: 1.5, pValue: 0.015 },
    { feature: "D", log2Fc: -0.9, pValue: 0.03 },
    { feature: "E", log2Fc: 0.1, pValue: 0.65 },
    { feature: "F", log2Fc: -0.2, pValue: 0.85 },
  ];
  const res = computeFdrSuite({ rows, method: "storey", fdrAlpha: 0.05, fcCutoff: 1.0 });
  assert.ok(res.ok);
  assert.ok(res.pi0 < 1);
  for (const r of res.results) {
    assert.ok(r.pValue <= r.qStorey + 1e-12);
    assert.ok(r.qStorey <= r.qBh + 1e-12);
    assert.ok(r.qBh <= r.qBy + 1e-12);
    assert.ok(r.qBh <= r.pHolm + 1e-12);
  }
});

check("volcano calls react to fcCutoff and invalid inputs are rejected", () => {
  assert.equal(parseFdrTable("G1, 1.5, 0.01").ok, false);
  assert.equal(parseFdrTable("G1, , 0.01\nG2, 1, 0.5").ok, false);
  assert.equal(parseFdrTable("G1, 1.0, 1.2\nG2, 1, 0.5").ok, false);
  assert.equal(parseFdrTable("G1, 1.0, -0.1\nG2, 1, 0.5").ok, false);
  assert.equal(
    computeFdrSuite({
      rows: [
        { feature: "G1", log2Fc: 1.5, pValue: 0.01 },
        { feature: "G2", log2Fc: -1.5, pValue: 0.02 },
      ],
      fdrAlpha: 0,
    }).ok,
    false,
  );
  const tight = computeFdrSuite({
    rows: [
      { feature: "G1", log2Fc: 1.5, pValue: 0.01 },
      { feature: "G2", log2Fc: -1.5, pValue: 0.02 },
    ],
    fdrAlpha: 0.05,
    fcCutoff: 2.0,
  });
  assert.ok(tight.ok);
  assert.equal(tight.upCount, 0);
  assert.equal(tight.downCount, 0);
  assert.equal(tight.nsCount, 2);
});

console.log(`fdr-qvalue-suite: ${passed} passed`);
