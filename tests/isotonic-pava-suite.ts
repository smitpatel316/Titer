import assert from "node:assert/strict";
import {
  fitIsotonicPava,
  parseIsotonicPoints,
} from "../src/stats/xy/isotonic-pava-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exact PAVA pools [1,4,2,5] to [1,3,3,5] and decreasing mirrors increasing", () => {
  const pts = [
    { x: 1, y: 1 },
    { x: 2, y: 4 },
    { x: 3, y: 2 },
    { x: 4, y: 5 },
  ];
  const inc = fitIsotonicPava({ points: pts, direction: "increasing", nPerm: 500 });
  assert.ok(inc.ok);
  assert.equal(inc.nBlocks, 3);
  const expected = [1, 3, 3, 5];
  inc.fitted.forEach((f, idx) => assert.ok(Math.abs(f.yHat - expected[idx]) < 1e-12));

  const dec = fitIsotonicPava({
    points: pts.map((p) => ({ x: p.x, y: -p.y })),
    direction: "decreasing",
    nPerm: 500,
  });
  assert.ok(dec.ok);
  assert.equal(dec.nBlocks, 3);
  dec.fitted.forEach((f, idx) => assert.ok(Math.abs(f.yHat + expected[idx]) < 1e-12));
});

check("monotone dose-response gives pMono < 0.01; flat alternating noise gives pMono > 0.2", () => {
  const mono = Array.from({ length: 10 }, (_, i) => ({ x: i + 1, y: 2 * (i + 1) }));
  const rMono = fitIsotonicPava({ points: mono, direction: "increasing", nPerm: 1000, seed: 42 });
  assert.ok(rMono.ok);
  assert.equal(rMono.r2Iso, 1);
  assert.ok(rMono.pMono < 0.01);

  const flat = [1, 5, 2, 4, 1, 5, 2, 4].map((y, i) => ({ x: i + 1, y }));
  const rFlat = fitIsotonicPava({ points: flat, direction: "increasing", nPerm: 1000, seed: 42 });
  assert.ok(rFlat.ok);
  assert.ok(rFlat.pMono > 0.2);
});

check("rejects <4 points, constant x, and invalid text", () => {
  assert.equal(fitIsotonicPava({ points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }] }).ok, false);
  assert.equal(
    fitIsotonicPava({ points: [{ x: 1, y: 1 }, { x: 1, y: 2 }, { x: 1, y: 3 }, { x: 1, y: 4 }] }).ok,
    false,
  );
  assert.equal(parseIsotonicPoints("").ok, false);
  assert.equal(parseIsotonicPoints("1,2\n2,bad\n3,4\n4,5").ok, false);
});

console.log(`isotonic-pava-suite: ${passed} passed`);
