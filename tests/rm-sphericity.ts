import assert from "node:assert/strict";
import { runRmSphericitySuite } from "../src/stats/column/rm-sphericity-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  
check("sweep179 D6: GG/Mauchly scale-invariant at 1e-6 scale; constant matrix errors", () => {
  const mat = [
    [10, 10.0, 20], [11, 11.1, 43], [12, 12.0, 19], [13, 12.9, 48],
    [14, 14.0, 21], [15, 15.1, 50], [16, 16.0, 20], [17, 16.9, 53],
  ];
  const base = runRmSphericitySuite(mat);
  const tiny = runRmSphericitySuite(mat.map((r) => r.map((v) => v * 1e-6)));
  assert.ok(!("error" in base) && !("error" in tiny));
  assert.ok(Math.abs(base.ggEpsilon - tiny.ggEpsilon) < 1e-9);
  assert.ok(tiny.ggEpsilon < 0.7);
  assert.ok(base.mauchlyW !== null && tiny.mauchlyW !== null);
  assert.ok(Math.abs(base.mauchlyW - tiny.mauchlyW) < 1e-9);
  assert.ok("error" in runRmSphericitySuite([[1, 1, 1], [1, 1, 1], [1, 1, 1]]));
});

console.log(`ok   ${name}`);
  passed++;
}

check("compound symmetry yields GG ε ≈ 1 and Mauchly W ≈ 1", () => {
  const mat = [
    [10, 14, 18],
    [12, 16, 20],
    [11, 15, 19],
    [14, 18, 22],
    [13, 17, 21],
    [9, 13, 17],
  ];
  // Add tiny symmetric perturbation to avoid zero error SS
  mat[0]![0] += 0.2;
  mat[1]![1] += 0.2;
  mat[2]![2] += 0.2;
  mat[3]![0] -= 0.2;
  mat[4]![1] -= 0.2;
  mat[5]![2] -= 0.2;

  const res = runRmSphericitySuite(mat, { conditionNames: ["Pre", "Mid", "Post"] });
  assert.ok(!("error" in res));
  assert.ok(res.ggEpsilon > 0.9);
  assert.ok(res.mauchlyW !== null && res.mauchlyW > 0.9);
  assert.ok(res.pGG >= res.pUnadjusted - 1e-12);
  assert.ok(res.hfEpsilon >= res.ggEpsilon - 1e-12);
});

check("strongly non-spherical data drops GG ε < 0.7 and adjusts p-value upward", () => {
  const mat = [
    [10, 10.0, 20],
    [11, 11.1, 43],
    [12, 12.0, 19],
    [13, 12.9, 48],
    [14, 14.0, 21],
    [15, 15.1, 50],
    [16, 16.0, 20],
    [17, 16.9, 53],
  ];
  const res = runRmSphericitySuite(mat);
  assert.ok(!("error" in res));
  assert.ok(res.f > 1);
  assert.ok(res.ggEpsilon < 0.7);
  assert.ok(res.hfEpsilon >= res.ggEpsilon);
  assert.ok(res.pGG >= res.pUnadjusted - 1e-12);
  assert.ok(res.mauchlyW !== null && res.mauchlyW < 0.5);
  assert.equal(res.sphericityViolated, true);
});

check("n = k computes Mauchly W (sweep179 D6) and refuses invalid dimensions", () => {
  const res = runRmSphericitySuite([
    [1, 3, 7],
    [2, 5, 6],
    [3, 4, 9],
  ]);
  assert.ok(!("error" in res));
  assert.ok(res.mauchlyW !== null && res.mauchlyW >= 0 && res.mauchlyW <= 1);
  assert.ok(res.mauchlyP !== null);

  assert.ok("error" in runRmSphericitySuite([[1, 2, 3], [4, 5, 6]]));
  assert.ok("error" in runRmSphericitySuite([[1, 2], [3, 4], [5, 6]]));
});

console.log(`rm-sphericity: ${passed} passed`);
