/// <reference types="node" />
// Lane C (plane15/cr-flow-files) — Round 15 remainder verification +
// focused bug-hunt pin. Base: origin/main 63e5e290 (2.6.2 build 75).
// Standalone: node --import tsx tests/plane15/c.ts
// FIX pins fail on base, pass on head. CONTROL pins pass on both.
// test:plane15 wiring is deferred to Atlas at drain (shared
// tests/checks.ts is never edited from a lane branch).
//
// Derivation: the #216 flow/files/import cluster (Med 1,2,3,4,6,7,11-19,
// 23-27,53,61,63; Low 19,28-42,87,91,92,93,163,164,186,198-203,210,300)
// is fully dispositioned by #220/#221/#224/#229/#236 (merged). R14 seeds
// re-verified on 63e5e290: Low91/Low88 shared-checks fixtures (Atlas,
// excluded), Low104/Low277 fixed by open #240, Low153 picker copy
// (Lane D). Zero fixable in-cluster rows remain, so this lane bug-hunts
// adjacent density/transform edges (R14 fixed smoothGrid sigma):
//  - BUG15-C1: logicle/hyperlog accept (M+A)·ln10 past exp overflow;
//    the coefficient solve collapses (a=0) and every event maps to one
//    constant display value whose inverse is 0. The bug127 arcsinh
//    guard (same 700 bound) was never mirrored to these kinds.
//  - BUG15-C2: linearEdges span overflow (hi-lo = Infinity) yields NaN
//    edges, so bin2D/histogram1D count events in `total` that land in
//    no bin (total != sum of counts) — silent mass loss.
//  - BUG15-C3: pointDensities throws TypeError on degenerate (zero/
//    NaN-width) edges instead of scoring 0 like non-finite coordinates.
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import { bin2D, histogram1D, pointDensities, linearEdges } from "../../src/flow/density";
import {
  resolveTransform,
  applyTransformValue,
  invertTransformValue,
} from "../../src/flow/transforms";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void | Promise<void>) => {
  return (async () => {
    try {
      await fn();
      pass++;
      console.log(`ok   ${name}`);
    } catch (err) {
      fail++;
      console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  })();
};
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
const throwsWith = (fn: () => unknown, needle: string) => {
  try {
    fn();
  } catch (err) {
    ok(err instanceof Error && err.message.includes(needle), `error names ${needle}: ${String(err)}`);
    return;
  }
  throw new Error(`expected a throw naming ${needle}`);
};

// ── BUG15-C1: logicle/hyperlog exp-overflow guard ──────────────────────
await check("BUG15-C1: logicle M=400 (exp(b) overflows) is rejected at resolve", () => {
  throwsWith(() => resolveTransform("logicle", { M: 400 }), "700");
});
await check("BUG15-C1: hyperlog M=400 (exp(b) overflows) is rejected at resolve", () => {
  throwsWith(() => resolveTransform("hyperlog", { M: 400 }), "700");
});
await check("BUG15-C1: logicle (M+A)·ln10 past 700 via A inside its range is rejected", () => {
  // M=400, W=200 (W=M/2 edge) leaves A=3 inside [-200, 0]… A must lie in
  // [-W, M-2W] = [-200, 0]; A=0 keeps (M+A)·ln10 = 921 > 700.
  throwsWith(() => resolveTransform("logicle", { M: 400, W: 200, A: 0 }), "700");
});
await check("CONTROL: logicle/hyperlog at M=300 still resolve and round-trip", () => {
  for (const kind of ["logicle", "hyperlog"] as const) {
    const t = resolveTransform(kind, { M: 300 });
    for (const x of [0, 1, 100, 262144, -50]) {
      const back = invertTransformValue(t, applyTransformValue(t, x));
      ok(near(back, x, Math.max(1e-6, Math.abs(x) * 1e-9)), `${kind}(${x}) round-trips (got ${back})`);
    }
  }
});
await check("CONTROL: defaults and the arcsinh bug127 guard are unchanged", () => {
  const t = resolveTransform("logicle", {});
  strictEqual(applyTransformValue(t, 262144), 1);
  throwsWith(() => resolveTransform("arcsinh", { M: 400 }), "700");
});

// ── BUG15-C2: linearEdges span overflow ────────────────────────────────
await check("BUG15-C2: bin2D over [-1e308, 1e308] lands every event in a bin", () => {
  const r = bin2D(new Float32Array([0, 1e30]), new Float32Array([0, 1]), 8, 8, [-1e308, 1e308], [0, 1]);
  strictEqual(r.total, 2);
  strictEqual(r.counts.flat().reduce((s, v) => s + v, 0), 2, "total == sum of counts");
  ok(r.xEdges.every((e) => Number.isFinite(e)), "xEdges all finite");
  strictEqual(r.xEdges[0], -1e308);
  strictEqual(r.xEdges[8], 1e308);
});
await check("BUG15-C2: histogram1D over [-1e308, 1e308] lands every event in a bin", () => {
  const r = histogram1D(new Float32Array([0, 1]), 8, [-1e308, 1e308]);
  strictEqual(r.total, 2);
  strictEqual(r.counts.reduce((s, v) => s + v, 0), 2, "total == sum of counts");
});
await check("CONTROL: ordinary edges/counts are bit-identical to base", () => {
  deepStrictEqual(linearEdges(0, 1, 8), [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]);
  const g = bin2D(
    new Float32Array([0, 0.25, 0.5, 0.75, 1, -1, 2]),
    new Float32Array([0, 0.25, 0.5, 0.75, 1, -1, 2]),
    8, 8, [0, 1], [0, 1],
  );
  deepStrictEqual(g.counts[0], [2, 0, 0, 0, 0, 0, 0, 0]);
  strictEqual(g.counts.flat().reduce((s, v) => s + v, 0), 7);
  const h = histogram1D(new Float32Array([0, 0.5, 1, 1]), 8, [0, 1]);
  deepStrictEqual(h.counts, [1, 0, 0, 0, 1, 0, 0, 2]);
});

// ── BUG15-C3: pointDensities degenerate edges ──────────────────────────
await check("BUG15-C3: zero-width edges score 0 instead of throwing", () => {
  const out = pointDensities(
    new Float32Array([0.5, 0.5]), new Float32Array([0.5, 0.5]),
    [[1, 2], [3, 4]], [0.5, 0.5], [0.5, 0.5],
  );
  deepStrictEqual(Array.from(out), [0, 0]);
});
await check("BUG15-C3: NaN edges score 0 instead of propagating NaN", () => {
  const out = pointDensities(
    new Float32Array([0.5]), new Float32Array([0.5]),
    [[1, 2], [3, 4]], [NaN, 1], [0, 1],
  );
  deepStrictEqual(Array.from(out), [0]);
});
await check("CONTROL: ordinary densities are unchanged", () => {
  const out = pointDensities(
    new Float32Array([0.25, 0.5]), new Float32Array([0.25, 0.5]),
    [[1, 2], [3, 4]], [0, 1], [0, 1],
  );
  deepStrictEqual(Array.from(out), [0.25, 0.625]);
});

console.log(`\nplane15/c: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
