/// <reference types="node" />
// Lane C (plane16/cr-flow-files) — Round 16 derivation close-out +
// adversarial bug-hunt pin. Base: origin/main 63e5e290 (2.6.2 build 75).
// Standalone: node --import tsx tests/plane16/c.ts
// FIX pins fail on base, pass on head. CONTROL pins pass on both.
// test:plane16 wiring is deferred to Atlas at drain (shared
// tests/checks.ts is never edited from a lane branch).
//
// Derivation: the #216 flow/files/import cluster was exhausted in
// R14/R15 (#238/#249, both still open) and sweep-131 lanes claim the
// adjacent flow defects (#252 pzfx pre-scan, #253 Rust flow, #254
// flow/gating/wsp) — cited in the PR, not duplicated. Remaining
// seeds: Low91/Low88 are tests/checks.ts fixtures (Atlas; exact
// patch text in the PR body), Low153 fixed by open #248. Zero
// fixable derivation rows remain, so this lane bug-hunts adjacent
// edges the prior rounds did not claim:
//  - BUG16-C1: bin2D/histogram1D explicit ranges that are inverted,
//    NaN/Infinity-ended, or equal-at-huge-magnitude break the
//    documented invariant "every finite pair lands in exactly one
//    bin" — inverted ranges THROW a cryptic TypeError (zero-width
//    edges -> NaN bin index), NaN-ended ranges silently lose all
//    mass (total != sum of counts). binCenters overflows to
//    Infinity for same-sign huge edges.
//  - BUG16-C2: linear transform accepts T+A overflowing to
//    Infinity; every event then maps to ~0 (constant map) and the
//    inverse is Inf/NaN. The arcsinh/logicle guards reject their
//    overflow space by name; linear's sum was only checked > 0.
//  - BUG16-C3: solveMonotonic's tolerance has an absolute 1e-12
//    floor in DATA units, so for a top-of-scale T far below 1
//    (e.g. 1e-200 from a crafted transform definition) iteration 0
//    returns y=0 for every small x — apply(0) comes back 0 instead
//    of x1=(A+W)/(M+A), the defining zero property.
//  - BUG16-C4: resolvePopulationIndices recurses over parent /
//    boolean-reference chains; a child-first ordering of a deep
//    tree (crafted .wsp/Gating-ML) dies with RangeError: Maximum
//    call stack size exceeded instead of a named refusal.
//  - BUG16-C5: TS invertMatrix diverges from the Rust mirror
//    (flow_store.rs #135): the ill-scaled [[1e-11,1e300],[0,1e-11]]
//    inverts to Inf/NaN entries silently in TS (Rust refuses by
//    name), and uniformly tiny well-conditioned matrices
//    ([[1e-13,0],[0,1e-13]]) are refused as "singular" by the
//    absolute 1e-12 pivot threshold.
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import { bin2D, histogram1D, binCenters } from "../../src/flow/density";
import {
  resolveTransform,
  applyTransformValue,
  invertTransformValue,
} from "../../src/flow/transforms";
import { invertMatrix, compensateColumns } from "../../src/flow/compensation";
import { resolvePopulationIndices } from "../../src/flow/stats";
import type { FlowPopulationRef } from "../../src/flow/sample";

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
const sum2d = (counts: number[][]) => counts.flat().reduce((s, v) => s + v, 0);

// ── BUG16-C1: density explicit-range sanitization ───────────────────────
await check("BUG16-C1: bin2D inverted ranges do not throw and land every event", () => {
  const r = bin2D(new Float32Array([0.5, 0.25]), new Float32Array([0.5, 0.75]), 8, 8, [1, 0], [1, 0]);
  strictEqual(r.total, 2);
  strictEqual(sum2d(r.counts), 2, "total == sum of counts");
  strictEqual(r.xEdges[0], 0);
  strictEqual(r.xEdges[8], 1);
});
await check("BUG16-C1: bin2D NaN-ended range lands every finite event", () => {
  const r = bin2D(new Float32Array([0.5]), new Float32Array([0.5]), 8, 8, [NaN, 1], [0, 1]);
  strictEqual(r.total, 1);
  strictEqual(sum2d(r.counts), 1, "total == sum of counts");
  ok(r.xEdges.every((e) => Number.isFinite(e)), "xEdges all finite");
});
await check("BUG16-C1: bin2D infinite-ended ranges land every finite event", () => {
  const r = bin2D(new Float32Array([0.5, -2]), new Float32Array([0.5, 3]), 8, 8, [-Infinity, Infinity], [0, 1]);
  strictEqual(r.total, 2);
  strictEqual(sum2d(r.counts), 2, "total == sum of counts");
  ok(r.xEdges.every((e) => Number.isFinite(e)), "xEdges all finite");
});
await check("BUG16-C1: histogram1D inverted and NaN ranges land every finite value", () => {
  const inv = histogram1D(new Float32Array([0.5, 0.25]), 8, [1, 0]);
  strictEqual(inv.total, 2);
  strictEqual(inv.counts.reduce((s, v) => s + v, 0), 2, "total == sum of counts");
  const nan = histogram1D(new Float32Array([0.5]), 8, [NaN, NaN]);
  strictEqual(nan.total, 1);
  strictEqual(nan.counts.reduce((s, v) => s + v, 0), 1, "total == sum of counts");
  ok(nan.edges.every((e) => Number.isFinite(e)), "edges all finite");
});
await check("BUG16-C1: bin2D equal endpoints at huge magnitude land every event", () => {
  const r = bin2D(new Float32Array([0.5]), new Float32Array([0.5]), 8, 8, [1e308, 1e308], [0, 1]);
  strictEqual(r.total, 1);
  strictEqual(sum2d(r.counts), 1, "total == sum of counts");
});
await check("BUG16-C1: binCenters midpoint does not overflow to Infinity", () => {
  deepStrictEqual(binCenters([1e308, 1e308]), [1e308]);
  deepStrictEqual(binCenters([-1e308, 1e308]), [0]);
  const c = binCenters([-1e308, -5e307, 1e308]);
  ok(c.every((v) => Number.isFinite(v)), `centers finite: ${c}`);
});
await check("CONTROL: ordinary density results are bit-identical to base", () => {
  const g = bin2D(
    new Float32Array([0, 0.25, 0.5, 0.75, 1, -1, 2]),
    new Float32Array([0, 0.25, 0.5, 0.75, 1, -1, 2]),
    8, 8, [0, 1], [0, 1],
  );
  deepStrictEqual(g.counts[0], [2, 0, 0, 0, 0, 0, 0, 0]);
  strictEqual(sum2d(g.counts), 7);
  const h = histogram1D(new Float32Array([0, 0.5, 1, 1]), 8, [0, 1]);
  deepStrictEqual(h.counts, [1, 0, 0, 0, 1, 0, 0, 2]);
  deepStrictEqual(binCenters([0, 0.125, 0.5, 1]), [0.0625, 0.3125, 0.75]);
});

// ── BUG16-C2: linear T+A overflow ───────────────────────────────────────
await check("BUG16-C2: linear with T+A overflowing to Infinity is rejected at resolve", () => {
  throwsWith(() => resolveTransform("linear", { T: 1e308, A: 1e308 }), "T + A");
});
await check("CONTROL: linear with a finite (even huge) T+A still resolves and applies", () => {
  const t = resolveTransform("linear", { T: 5e307, A: 5e307 });
  strictEqual(applyTransformValue(t, 5), 0.5);
  strictEqual(applyTransformValue(resolveTransform("linear", {}), 262144), 1);
  strictEqual(invertTransformValue(t, 0.5), 0);
});

// ── BUG16-C3: solver tolerance floor vs tiny top-of-scale ───────────────
await check("BUG16-C3: logicle at T=1e-200 maps data 0 to x1, not to 0", () => {
  const t = resolveTransform("logicle", { T: 1e-200 });
  ok(near(applyTransformValue(t, 0), 0.5 / 4.5, 1e-9), `apply(0)=${applyTransformValue(t, 0)} want ${(0.5 / 4.5)}`);
  ok(near(applyTransformValue(t, 1e-200), 1, 1e-9), `apply(T)=${applyTransformValue(t, 1e-200)} want 1`);
});
await check("BUG16-C3: hyperlog at T=1e-200 maps data 0 to x1, not to 0", () => {
  const t = resolveTransform("hyperlog", { T: 1e-200 });
  ok(near(applyTransformValue(t, 0), 0.5 / 4.5, 1e-9), `apply(0)=${applyTransformValue(t, 0)} want ${(0.5 / 4.5)}`);
});
await check("CONTROL: default logicle/hyperlog anchors are unchanged", () => {
  const l = resolveTransform("logicle", {});
  strictEqual(applyTransformValue(l, 262144), 1);
  ok(near(applyTransformValue(l, 0), 0.5 / 4.5, 1e-12), `logicle apply(0)=${applyTransformValue(l, 0)}`);
  const h = resolveTransform("hyperlog", {});
  strictEqual(applyTransformValue(h, 262144), 1);
  ok(near(applyTransformValue(h, 0), 0.5 / 4.5, 1e-12), `hyperlog apply(0)=${applyTransformValue(h, 0)}`);
});

// ── BUG16-C5: invertMatrix parity with the Rust mirror ──────────────────
await check("BUG16-C5: ill-scaled matrix that inverts to Inf is refused by name (Rust #135 parity)", () => {
  throwsWith(() => invertMatrix([[1e-11, 1e300], [0, 1e-11]]), "finite");
});
await check("BUG16-C5: uniformly tiny well-conditioned matrices invert (scale-relative pivot)", () => {
  deepStrictEqual(invertMatrix([[1e-13, 0], [0, 1e-13]]), [[1e13, 0], [0, 1e13]]);
  const inv = invertMatrix([[1e308, 0], [0, 1e-308]]);
  ok(inv.flat().every((v) => Number.isFinite(v)), `inverse entries finite: ${inv.flat()}`);
  strictEqual(inv[0][0], 1e-308);
  strictEqual(inv[1][1], 1e308);
});
await check("BUG16-C5: the public compensateColumns path refuses the ill-scaled matrix", () => {
  throwsWith(
    () =>
      compensateColumns(
        [new Float32Array([1, 2]), new Float32Array([3, 4])],
        ["FL1", "FL2"],
        ["FL1", "FL2"],
        [[1e-11, 1e300], [0, 1e-11]],
      ),
    "finite",
  );
});
await check("CONTROL: ordinary, singular and ill-conditioned inverses are unchanged", () => {
  deepStrictEqual(invertMatrix([[2, 0], [0, 4]]), [[0.5, 0], [0, 0.25]]);
  throwsWith(() => invertMatrix([[1, 1], [1, 1]]), "singular");
  throwsWith(() => invertMatrix([[1, 1], [1, 1 + 1e-13]]), "singular");
});

// ── BUG16-C4: gating resolution depth cap ───────────────────────────────
const chainPops = (depth: number): FlowPopulationRef[] => {
  const pops: FlowPopulationRef[] = [];
  for (let i = depth - 1; i >= 0; i--) {
    pops.push({
      id: `p${i}`,
      name: `p${i}`,
      parentId: i === 0 ? null : `p${i - 1}`,
      predicate: { kind: "range", param: "FSC", min: 0 },
    });
  }
  return pops;
};
await check("BUG16-C4: child-first deep gating chain gets a named depth refusal, not RangeError", () => {
  throwsWith(
    () => resolvePopulationIndices([new Float32Array([1, 2, 3])], ["FSC"], chainPops(5000)),
    "deeper than 200",
  );
});
await check("CONTROL: ordinary-depth chains resolve and cycles still refuse by name", () => {
  const resolved = resolvePopulationIndices(
    [new Float32Array([1, 2, 3])],
    ["FSC"],
    chainPops(100),
  );
  strictEqual(resolved.get("p99")?.length, 3);
  const cyclic: FlowPopulationRef[] = [
    { id: "a", name: "a", parentId: "b", predicate: { kind: "range", param: "FSC", min: 0 } },
    { id: "b", name: "b", parentId: "a", predicate: { kind: "range", param: "FSC", min: 0 } },
  ];
  throwsWith(
    () => resolvePopulationIndices([new Float32Array([1])], ["FSC"], cyclic),
    "cycle",
  );
});

console.log(`\nplane16/c: ${pass} passed / ${fail} failed`);
if (fail > 0) process.exit(1);
