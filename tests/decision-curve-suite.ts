import assert from "node:assert/strict";
import {
  analyzeDecisionCurve,
  parseDcaRows,
  type DcaObs,
} from "../src/stats/column/decision-curve-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("perfect model achieves exact Vickers-Elkin net benefit and positive NIA", () => {
  const rows: DcaObs[] = [
    ...Array.from({ length: 6 }, () => ({ y: 0 as const, p: 0.05 })),
    ...Array.from({ length: 4 }, () => ({ y: 1 as const, p: 0.95 })),
  ];
  const res = analyzeDecisionCurve({ rows, focusThreshold: 0.2 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.focusNbModel - 0.4) < 1e-12);
  assert.ok(Math.abs(res.focusNbAll - (0.4 - 0.6 * 0.25)) < 1e-12);
  assert.ok(Math.abs(res.focusNiaPer100 - 60) < 1e-12);
  assert.equal(res.beatsBoth, true);
});

check("constant prevalence model never beats treat-all or treat-none", () => {
  const rows: DcaObs[] = [
    ...Array.from({ length: 6 }, () => ({ y: 0 as const, p: 0.4 })),
    ...Array.from({ length: 4 }, () => ({ y: 1 as const, p: 0.4 })),
  ];
  const res = analyzeDecisionCurve({ rows, focusThreshold: 0.2 });
  assert.ok(res.ok);
  assert.equal(res.beatsBoth, false);
  assert.ok(Math.abs(res.focusNiaPer100) < 1e-12);
  assert.equal(res.usableMin, null);
});

check("rejects invalid thresholds, probabilities, non-binary y, and all-zero outcomes", () => {
  const rows: DcaObs[] = [
    ...Array.from({ length: 6 }, () => ({ y: 0 as const, p: 0.1 })),
    ...Array.from({ length: 4 }, () => ({ y: 1 as const, p: 0.8 })),
  ];
  assert.equal(analyzeDecisionCurve({ rows, focusThreshold: 0.001 }).ok, false);
  assert.equal(analyzeDecisionCurve({ rows, focusThreshold: 0.99 }).ok, false);
  assert.equal(analyzeDecisionCurve({ rows: rows.map((r) => ({ y: 0, p: r.p })) }).ok, false);
  assert.equal(parseDcaRows("0, 1.2\n1, 0.5\n0, 0.2\n1, 0.8\n0, 0.3\n1, 0.7\n0, 0.4\n1, 0.6\n0, 0.1\n1, 0.9").ok, false);
});

console.log(`decision-curve-suite: ${passed} passed`);
