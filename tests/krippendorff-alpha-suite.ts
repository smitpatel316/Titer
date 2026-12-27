import assert from "node:assert/strict";
import {
  analyzeKrippendorffAlpha,
  parseRatingMatrix,
} from "../src/stats/contingency/krippendorff-alpha-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

const MISSING_MATRIX = [
  ["1", "1", "1"],
  ["2", "2", null],
  ["3", "3", "3"],
  ["1", "2", null],
  ["2", "3", "2"],
  ["1", null, "1"],
];

check("missing-data 6x3 matches exact nominal 23/37 and interval 59/73", () => {
  const nom = analyzeKrippendorffAlpha({ matrix: MISSING_MATRIX, metric: "nominal", nBoot: 500 });
  const ord = analyzeKrippendorffAlpha({ matrix: MISSING_MATRIX, metric: "ordinal", nBoot: 500 });
  const intv = analyzeKrippendorffAlpha({ matrix: MISSING_MATRIX, metric: "interval", nBoot: 500 });
  assert.ok(nom.ok && ord.ok && intv.ok);
  assert.ok(Math.abs(nom.alpha - 23 / 37) < 1e-12);
  assert.ok(Math.abs(intv.alpha - 59 / 73) < 1e-12);
  assert.ok(ord.alpha > nom.alpha);
  assert.equal(nom.missingCells, 3);
  assert.equal(nom.nSubjectsPairable, 6);
});

check("complete-data nominal theorem matches Fleiss kappa + (1-kappa)/(N*m); perfect => 1", () => {
  const complete = [
    ["A", "A", "A"],
    ["B", "B", "A"],
    ["B", "B", "B"],
    ["C", "C", "C"],
    ["A", "C", "A"],
    ["B", "B", "B"],
    ["C", "B", "C"],
    ["A", "A", "A"],
  ];
  const res = analyzeKrippendorffAlpha({ matrix: complete, metric: "nominal", nBoot: 300 });
  assert.ok(res.ok);
  // Compute Fleiss kappa directly
  const N = complete.length;
  const m = 3;
  const counts = new Map<string, number>();
  let pBarSum = 0;
  for (const row of complete) {
    const rc = new Map<string, number>();
    for (const c of row) {
      counts.set(c, (counts.get(c) ?? 0) + 1);
      rc.set(c, (rc.get(c) ?? 0) + 1);
    }
    let eqPairs = 0;
    for (const v of rc.values()) eqPairs += v * (v - 1);
    pBarSum += eqPairs / (m * (m - 1));
  }
  const pBar = pBarSum / N;
  let pe = 0;
  for (const v of counts.values()) pe += (v / (N * m)) ** 2;
  const fleissKappa = (pBar - pe) / (1 - pe);
  const expectedAlpha = fleissKappa + (1 - fleissKappa) / (N * m);
  assert.ok(Math.abs(res.alpha - expectedAlpha) < 1e-12);

  const perfect = [
    ["1", "1", "1"],
    ["2", "2", "2"],
    ["3", "3", "3"],
  ];
  const perfRes = analyzeKrippendorffAlpha({ matrix: perfect, metric: "nominal", nBoot: 200 });
  assert.ok(perfRes.ok);
  assert.equal(perfRes.alpha, 1);
});

check("deterministic bootstrap and strict input validation", () => {
  const r1 = analyzeKrippendorffAlpha({ matrix: MISSING_MATRIX, metric: "nominal", nBoot: 300, seed: 7 });
  const r2 = analyzeKrippendorffAlpha({ matrix: MISSING_MATRIX, metric: "nominal", nBoot: 300, seed: 7 });
  assert.ok(r1.ok && r2.ok);
  assert.equal(r1.ciLow, r2.ciLow);
  assert.equal(r1.ciHigh, r2.ciHigh);

  assert.equal(
    analyzeKrippendorffAlpha({ matrix: [["a", "b"], ["a", "a"]], metric: "ordinal" }).ok,
    false,
  );
  assert.equal(
    analyzeKrippendorffAlpha({ matrix: [["1", "1"], ["1", "1"]], metric: "nominal" }).ok,
    false,
  );
  assert.equal(
    analyzeKrippendorffAlpha({ matrix: [["1", null], ["2", null]], metric: "nominal" }).ok,
    false,
  );
  assert.equal(parseRatingMatrix("1, 2\n3").ok, false);
  assert.equal(parseRatingMatrix("").ok, false);
});

console.log(`krippendorff-alpha-suite: ${passed} passed`);
