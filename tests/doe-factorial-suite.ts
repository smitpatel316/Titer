import assert from "node:assert/strict";
import {
  analyzeDoeFactorial,
  parseDoeRuns,
} from "../src/stats/grouped/doe-factorial-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exact 2^2 + center recovers A=10, B=4, AB=-2 and detects curvature=0", () => {
  const runs = [
    { levels: [-1, -1], response: 20 - 5 - 2 - 1 },
    { levels: [1, -1], response: 20 + 5 - 2 + 1 },
    { levels: [-1, 1], response: 20 - 5 + 2 + 1 },
    { levels: [1, 1], response: 20 + 5 + 2 - 1 },
    { levels: [0, 0], response: 20 },
  ];
  const res = analyzeDoeFactorial({ runs });
  assert.ok(res.ok);
  const byTerm = new Map(res.terms.map((t) => [t.term, t.effect]));
  assert.ok(Math.abs((byTerm.get("A") ?? 0) - 10) < 1e-12);
  assert.ok(Math.abs((byTerm.get("B") ?? 0) - 4) < 1e-12);
  assert.ok(Math.abs((byTerm.get("A×B") ?? 0) - -2) < 1e-12);
  assert.ok(res.curvature !== null && Math.abs(res.curvature) < 1e-12);
});

check("replicated 2^2 with +6 center-point curvature triggers pCurvature < 0.01", () => {
  const parsed = parseDoeRuns(
    [
      "A, B, Yield",
      "-1, -1, 12.1",
      "-1, -1, 11.9",
      "1, -1, 24.2",
      "1, -1, 23.8",
      "-1, 1, 18.1",
      "-1, 1, 17.9",
      "1, 1, 26.1",
      "1, 1, 25.9",
      "0, 0, 26.0",
      "0, 0, 25.8",
      "0, 0, 26.2",
    ].join("\n"),
  );
  assert.ok(parsed.ok);
  const res = analyzeDoeFactorial({ runs: parsed.runs, factorNames: parsed.factorNames });
  assert.ok(res.ok);
  assert.equal(res.topTerm, "A");
  assert.ok(res.curvature !== null && Math.abs(res.curvature - 6) < 0.1);
  assert.ok(res.pCurvature !== null && res.pCurvature < 0.01);
});

check("unreplicated 2^3 computes Lenth PSE; rejects missing corner and bad levels", () => {
  const noises = [0.15, -0.25, 0.30, -0.10, -0.20, 0.05, 0.12, -0.18];
  const runs = [];
  let idx = 0;
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      for (const c of [-1, 1]) {
        runs.push({ levels: [a, b, c], response: 10 + 4 * a - 2 * b + 1 * c + 0.5 * a * b + noises[idx]! });
        idx++;
      }
    }
  }
  const res = analyzeDoeFactorial({ runs });
  assert.ok(res.ok);
  assert.equal(res.k, 3);
  assert.equal(res.dfPureError, 0);
  assert.ok(res.lenthPse !== null && res.lenthPse > 0);
  assert.equal(res.topTerm, "A");

  assert.equal(analyzeDoeFactorial({ runs: runs.slice(1) }).ok, false);
  assert.equal(parseDoeRuns("0, 1, 10\n-1, -1, 5\n1, -1, 8\n1, 1, 9").ok, false);
  assert.equal(parseDoeRuns("").ok, false);
});

console.log(`doe-factorial-suite: ${passed} passed`);
