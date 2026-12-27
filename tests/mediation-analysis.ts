import assert from "node:assert/strict";
import { analyzeMediation, parseMediationRows } from "../src/stats/multiple/mediation-analysis";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

const EM = [0.2, -0.3, 0.1, 0.4, -0.2, -0.1, 0.3, -0.4, 0.2, -0.1, -0.3, 0.2, 0.1, -0.2, 0.4, -0.3, 0.1, 0.2, -0.4, 0.1];
const EY = [-0.1, 0.3, -0.2, 0.1, 0.4, -0.3, 0.2, 0.1, -0.4, 0.2, 0.1, -0.3, 0.2, -0.1, -0.2, 0.3, -0.1, 0.4, -0.2, 0.0];
const MED_ROWS = Array.from({ length: 20 }, (_, i) => {
  const x = i + 1;
  const m = 2 + 0.8 * x + EM[i];
  const y = 5 + 0.1 * x + 1.5 * m + EY[i];
  return { x, m, y };
});

check("exact algebraic identity ab + c' = c and Sobel/Aroian/Goodman ordering", () => {
  const res = analyzeMediation({ rows: MED_ROWS, nBoot: 1000, seed: 42 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.a * res.b + res.cPrime - res.c) < 1e-10);
  assert.ok(Math.abs(res.a - 0.8) < 0.05);
  assert.ok(Math.abs(res.b - 1.5) < 0.25);
  assert.ok(Math.abs(res.indirect - 1.2) < 0.2);
  assert.ok(res.pSobel < 0.001);
  assert.equal(res.bootSignificant, true);
  assert.ok(res.bootCiLow > 0);
  assert.ok(res.seAroian >= res.seSobel && res.seSobel >= res.seGoodman);
});

check("direct-only dataset with orthogonal M gives no mediation and pSobel > 0.2", () => {
  const xs = [-4, -3, -2, -1, 0, 0, 1, 2, 3, 4];
  const ms = [2, -3, 1, 4, -2, 2, -4, -1, 3, -2];
  const ys = xs.map((x, i) => 10 + 2 * x + (i % 2 === 0 ? 0.3 : -0.3));
  const rows = xs.map((x, i) => ({ x, m: ms[i], y: ys[i] }));
  const res = analyzeMediation({ rows, nBoot: 1000, seed: 42 });
  assert.ok(res.ok);
  assert.equal(res.bootSignificant, false);
  assert.equal(res.mediationType, "none");
  assert.ok(res.pSobel > 0.2);
});

check("deterministic bootstrap repeatability and input validation", () => {
  const r1 = analyzeMediation({ rows: MED_ROWS, nBoot: 500, seed: 99 });
  const r2 = analyzeMediation({ rows: MED_ROWS, nBoot: 500, seed: 99 });
  assert.ok(r1.ok && r2.ok);
  assert.equal(r1.bootCiLow, r2.bootCiLow);
  assert.equal(r1.bootCiHigh, r2.bootCiHigh);

  const collinear = Array.from({ length: 10 }, (_, i) => ({ x: i + 1, m: 2 * (i + 1), y: 5 + i }));
  assert.equal(analyzeMediation({ rows: collinear }).ok, false);
  const constX = Array.from({ length: 10 }, (_, i) => ({ x: 5, m: i, y: i * 2 }));
  assert.equal(analyzeMediation({ rows: constX }).ok, false);
  assert.equal(analyzeMediation({ rows: MED_ROWS.slice(0, 5) }).ok, false);
  assert.equal(analyzeMediation({ rows: MED_ROWS, nBoot: 50 }).ok, false);
  assert.equal(parseMediationRows("").ok, false);
  assert.equal(parseMediationRows("1,2,3\n4,5,bad\n7,8,9\n1,3,5\n2,4,6\n3,5,7").ok, false);
});

console.log(`mediation-analysis: ${passed} passed`);
