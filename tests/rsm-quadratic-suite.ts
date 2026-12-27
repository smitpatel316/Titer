import assert from "node:assert/strict";
import { fitRsmQuadratic, parseRsmRuns } from "../src/stats/grouped/rsm-quadratic-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

function buildCcd(fn: (x1: number, x2: number) => number, centerJitter = [0, 0, 0, 0, 0]) {
  const s = Math.SQRT2;
  const pts: [number, number][] = [
    [-1, -1], [1, -1], [-1, 1], [1, 1],
    [-s, 0], [s, 0], [0, -s], [0, s],
  ];
  const runs = pts.map(([x1, x2]) => ({ x1, x2, y: fn(x1, x2) }));
  for (const e of centerJitter) runs.push({ x1: 0, x2: 0, y: fn(0, 0) + e });
  return runs;
}

check("noiseless coupled CCD recovers exact coefficients and stationary maximum (0.8, 1.4)", () => {
  const runs = buildCcd((x1, x2) => 50 + 2 * x1 + 4 * x2 - 3 * x1 * x1 - 2 * x2 * x2 + 2 * x1 * x2);
  const res = fitRsmQuadratic({ runs });
  assert.ok(res.ok);
  assert.equal(res.stationaryType, "maximum");
  assert.ok(Math.abs((res.x1Star ?? 0) - 0.8) < 1e-10);
  assert.ok(Math.abs((res.x2Star ?? 0) - 1.4) < 1e-10);
  assert.ok(Math.abs(res.r2 - 1) < 1e-12);
  const byTerm = new Map(res.terms.map((t) => [t.term, t.estimate]));
  assert.ok(Math.abs((byTerm.get("X1×X2") ?? 0) - 2) < 1e-10);
});

check("replicated CCD computes lack-of-fit; classifies maximum, saddle, and minimum", () => {
  const maxRuns = buildCcd(
    (x1, x2) => 100 - 4 * (x1 - 0.5) ** 2 - 2 * (x2 + 0.5) ** 2,
    [0.2, -0.2, 0.1, -0.1, 0],
  );
  const maxRes = fitRsmQuadratic({ runs: maxRuns, factorNames: ["Temp", "pH"] });
  assert.ok(maxRes.ok);
  assert.equal(maxRes.stationaryType, "maximum");
  assert.ok(Math.abs((maxRes.x1Star ?? 0) - 0.5) < 0.02);
  assert.ok(Math.abs((maxRes.x2Star ?? 0) - -0.5) < 0.02);
  assert.equal(maxRes.dfPureError, 4);
  assert.equal(maxRes.dfLackOfFit, 3);
  assert.ok(maxRes.pLackOfFit !== null && maxRes.pLackOfFit > 0.2);

  const saddleRes = fitRsmQuadratic({ runs: buildCcd((x1, x2) => 50 + 4 * x1 * x1 - 4 * x2 * x2) });
  assert.ok(saddleRes.ok);
  assert.equal(saddleRes.stationaryType, "saddle");

  const minRes = fitRsmQuadratic({
    runs: buildCcd((x1, x2) => 10 + 3 * (x1 - 0.2) ** 2 + 5 * (x2 - 0.4) ** 2),
  });
  assert.ok(minRes.ok);
  assert.equal(minRes.stationaryType, "minimum");
  assert.ok(Math.abs((minRes.x1Star ?? 0) - 0.2) < 1e-10);
  assert.ok(Math.abs((minRes.x2Star ?? 0) - 0.4) < 1e-10);
});

check("rejects singular 2^2-only design, too few runs, and invalid text", () => {
  const singular = [
    { x1: -1, x2: -1, y: 10 }, { x1: 1, x2: -1, y: 12 },
    { x1: -1, x2: 1, y: 14 }, { x1: 1, x2: 1, y: 16 },
    { x1: -1, x2: -1, y: 10.1 }, { x1: 1, x2: -1, y: 11.9 },
    { x1: -1, x2: 1, y: 14.1 },
  ];
  assert.equal(fitRsmQuadratic({ runs: singular }).ok, false);
  assert.equal(fitRsmQuadratic({ runs: singular.slice(0, 6) }).ok, false);
  assert.equal(parseRsmRuns("").ok, false);
  assert.equal(parseRsmRuns("1, 2, bad\n0, 0, 1\n1, 1, 2\n-1, 1, 3\n1, -1, 4\n-1, -1, 5\n0, 1, 6").ok, false);
});

console.log(`rsm-quadratic-suite: ${passed} passed`);
