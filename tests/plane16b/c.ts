/// <reference types="node" />
// Lane C plane16b (flow/files adversarial round 3) — pins for the two
// R16C stated-unresolved seeds plus fresh parser/compensation defects.
// Base: origin/main 31fd7ca8 (2.6.3). Standalone:
//   node --import tsx tests/plane16b/c.ts
// FIX pins fail on base, pass on head. CONTROL pins pass on both.
// test:plane16b wiring is Atlas's at drain (shared tests/checks.ts is
// never edited from a lane branch; tests/plane16/c.ts is #262's pin
// file — cited as neighbour, extended only via this plane16b file).
//
// Seeds (from open PR #262's Unresolved list, re-verified on 31fd7ca8):
//  - Seed 1: log M=1e308 collapse — every positive event maps to
//    display exactly 1 and inverts to T (measured: 1,10,100,1000 all
//    -> 1 -> 262144). Fix: M·ln(base) ≤ 700, the sibling kinds' bound.
//    Adjacent same-oracle defect: log floor ≥ 1 (top of scale) piles
//    every event at the floor — a constant map inverting to 0.
//  - Seed 2: subnormal-T coefficient underflow — logicle/hyperlog
//    solved coefficient `a` is ∝ T (≈T/3.2e4 at the defaults), so
//    T≤1e-320 underflows `a` to exactly 0 and every event maps to a
//    constant display. Fix: refuse a non-positive/non-finite solved
//    `a` by name in resolve (TS + Rust). The T≥1e-200 solver
//    tolerance class stays #262's BUG16-C3 (cited, not duplicated);
//    hyperlog tiny-W is #268's (this guard's finite-`a` check covers
//    the W=1e-320 NaN case too — parent dedupes at rebase).
// Fresh defects (not claimed by #262/#268):
//  - wsp $P01N-only spelling: parameter silently dropped (canonical
//    $P<n>N lookup misses the $P01N key; $P01S/$P01B ignored too).
//    #268's Set dedupe does not fix the single-spelling lookup.
//  - wsp $PAR < 1: honouring the bogus bound dropped every parameter
//    with no warning. Now warned + the keys present are read.
//  - wsp duplicate raw attribute: last value silently won (`uri`
//    replaced outright). Now refused by name (exact-name only;
//    prefix variants keep today's local-name behaviour).
//  - compensation ragged columns: event count came from columns[0]
//    (possibly a short non-fluor column — silent truncation) and
//    short fluor columns read undefined -> NaN events. Now the
//    fluor columns' own length governs and ragged input refuses.
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import {
  resolveTransform,
  applyTransformValue,
  invertTransformValue,
} from "../../src/flow/transforms";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { buildFlowWorkspace } from "../../src/flow/workspace";
import { compensateColumns, compensateFluorochromeColumns } from "../../src/flow/compensation";
import type { FlowSampleRef } from "../../src/flow/sample";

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
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const throwsWith = (fn: () => unknown, needle: string) => {
  try {
    fn();
  } catch (err) {
    ok(err instanceof Error && err.message.includes(needle), `error names ${needle}: ${String(err)}`);
    return;
  }
  throw new Error(`expected a throw naming ${needle}`);
};

// ── Seed 1: log M·ln(base) bound + floor < 1 ────────────────────────────
await check("SEED1: log M=1e308 refused by name (display collapse)", () => {
  throwsWith(() => resolveTransform("log", { T: 262144, M: 1e308, base: 10 }), "M·ln(base)");
});
await check("SEED1: log M=400 base=10 refused; M=4.5 base=1e308 refused", () => {
  throwsWith(() => resolveTransform("log", { T: 262144, M: 400, base: 10 }), "M·ln(base)");
  throwsWith(() => resolveTransform("log", { T: 262144, M: 4.5, base: 1e308 }), "M·ln(base)");
});
await check("SEED1: log floor >= 1 refused by name (constant map)", () => {
  throwsWith(() => resolveTransform("log", { T: 262144, M: 4.5, floor: 1 }), "floor");
  throwsWith(() => resolveTransform("log", { T: 262144, M: 4.5, floor: 2 }), "floor");
  throwsWith(() => resolveTransform("log", { T: 262144, M: 4.5, floor: 1e308 }), "floor");
});
await check("CONTROL: log M=300 base=10 monotonic + round-trips; floor=-1e308 (Gating-ML flog) resolves", () => {
  const t = resolveTransform("log", { T: 262144, M: 300, base: 10 });
  const xs = [10, 100, 1000, 262144];
  const ys = xs.map((x) => applyTransformValue(t, x));
  for (let i = 1; i < ys.length; i++) ok(ys[i] > ys[i - 1], `strictly increasing at ${xs[i]}`);
  xs.forEach((x, i) => ok(near(invertTransformValue(t, ys[i]), x, 1e-6), `round-trip ${x}`));
  const flog = resolveTransform("log", { T: 262144, M: 4.5, floor: -1e308 });
  strictEqual(applyTransformValue(flog, 0), -1e308);
  const def = resolveTransform("log", { T: 262144, M: 4.5 });
  strictEqual(applyTransformValue(def, 262144), 1);
});

// ── Seed 2: subnormal-T coefficient underflow ───────────────────────────
await check("SEED2: logicle/hyperlog T=1e-320 and T=5e-324 refused by name", () => {
  for (const kind of ["logicle", "hyperlog"] as const) {
    throwsWith(() => resolveTransform(kind, { T: 1e-320, W: 0.5, M: 4.5, A: 0 }), "coefficient");
    throwsWith(() => resolveTransform(kind, { T: 5e-324, W: 0.5, M: 4.5, A: 0 }), "coefficient");
  }
});
await check("SEED2: hyperlog W=1e-320 refused (solved `a` NaN; #268 territory, covered by the same invariant)", () => {
  throwsWith(() => resolveTransform("hyperlog", { T: 262144, W: 1e-320, M: 4.5, A: 0 }), "coefficient");
});
await check("CONTROL: logicle/hyperlog T=1e-300 resolves; defaults map 0->x1 and T->1", () => {
  for (const kind of ["logicle", "hyperlog"] as const) {
    resolveTransform(kind, { T: 1e-300, W: 0.5, M: 4.5, A: 0 });
    const t = resolveTransform(kind, { T: 262144, W: 0.5, M: 4.5, A: 0 });
    ok(near(applyTransformValue(t, 0), 0.5 / 4.5, 1e-12), `${kind} apply(0)`);
    strictEqual(applyTransformValue(t, 262144), 1);
  }
});
await check("SEED2 (file surface): wsp logicle T=1e-320 import skips the transform with a warning, not a silent constant map", () => {
  const xml = wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4")).replace(
    "</Sample>",
    `<Transformations><logicle T="1e-320" W="0.5" M="4.5" A="0"><parameter name="CD4"/></logicle></Transformations></Sample>`,
  );
  const r = parseFlowWorkspace(xml);
  const sample = r.samples[0]!.sample;
  ok(!sample.transforms?.length, `no transform imported: ${JSON.stringify(sample.transforms)}`);
  ok(r.warnings.some((w) => w.includes("CD4") && w.includes("skipped")), `warning names the skip: ${r.warnings.join(" | ")}`);
});

// ── wsp $P<n> spellings, $PAR bound, duplicate attributes ───────────────
await check("WSP: lone $P01N parameter is read (with $P01S/$P01B companions)", () => {
  const r = parseFlowWorkspace(
    wspDoc(kw("$PAR", "2") + kw("$P01N", "CD4") + kw("$P01S", "FITC") + kw("$P01B", "18") + kw("$P2N", "CD8")),
  );
  deepStrictEqual(r.samples[0]!.sample.parameters, [
    { name: "CD4", stain: "FITC", bits: 18 },
    { name: "CD8" },
  ]);
});
await check("WSP: mixed spellings ($P1N + $P01S stain) combine", () => {
  const r = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P01S", "FITC") + kw("$P1R", "262144")));
  deepStrictEqual(r.samples[0]!.sample.parameters, [{ name: "CD4", stain: "FITC", range: 262144 }]);
});
await check("WSP: $P1N + $P01N duplicates collapse to one parameter", () => {
  const r = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P01N", "CD4")));
  strictEqual(r.samples[0]!.sample.parameters.length, 1);
});
await check("WSP: $PAR=0 / $PAR=-5 warn and read the keys present", () => {
  for (const par of ["0", "-5"]) {
    const r = parseFlowWorkspace(wspDoc(kw("$PAR", par) + kw("$P1N", "CD4") + kw("$P2N", "CD8")));
    deepStrictEqual(
      r.samples[0]!.sample.parameters.map((p) => p.name),
      ["CD4", "CD8"],
      `$PAR=${par} parameters recovered`,
    );
    ok(r.warnings.some((w) => w.includes("$PAR")), `$PAR=${par} warning: ${r.warnings.join(" | ")}`);
  }
});
await check("WSP: duplicate raw attribute refused by name", () => {
  throwsWith(
    () =>
      parseFlowWorkspace(
        `<Workspace><SampleList><Sample><DataSet uri="file:///tmp/good.fcs" uri="file:///tmp/evil.fcs"/><SampleNode name="S"/></Sample></SampleList></Workspace>`,
      ),
    "duplicate attribute",
  );
});
await check("CONTROL: $PAR bound still excludes past-bound parameters; prefix-variant attrs parse; truncated wsp refuses by name", () => {
  const bounded = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P2N", "CD8")));
  deepStrictEqual(bounded.samples[0]!.sample.parameters.map((p) => p.name), ["CD4"]);
  const prefixed = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///tmp/a.fcs" gating:uri="file:///tmp/a.fcs"/><SampleNode name="S"/></Sample></SampleList></Workspace>`,
  );
  strictEqual(prefixed.samples[0]!.sample.sourcePath, "/tmp/a.fcs");
  throwsWith(() => parseFlowWorkspace(`<Workspace><SampleList><Sam`), "unterminated");
  throwsWith(() => parseFlowWorkspace(`<Workspace>${"<a>".repeat(500)}</Workspace>`), "deeper than 200");
});

// ── Compensation ragged columns ─────────────────────────────────────────
await check("COMP: ragged fluorochrome columns refuse by name (no silent NaN)", () => {
  throwsWith(
    () =>
      compensateColumns(
        [new Float32Array([100, 200, 300]), new Float32Array([50])],
        ["CD4", "CD8"],
        ["CD4", "CD8"],
        [[1, 0], [0, 1]],
      ),
    "same number of events",
  );
});
await check("COMP: short columns[0] (non-fluor) no longer truncates fluorochrome output", () => {
  // Sweep 133: the whole-sample compensateColumns now refuses ragged
  // non-fluorochrome columns by name, so this fluorochrome-length
  // pin belongs to the fluorochrome-only form, whose contract
  // ignores non-fluorochrome columns entirely.
  const out = compensateFluorochromeColumns(
    [new Float32Array([9]), new Float32Array([100, 200]), new Float32Array([50, 60])],
    ["Time", "CD4", "CD8"],
    ["CD4", "CD8"],
    [[1, 0], [0, 1]],
  );
  deepStrictEqual(Array.from(out[0]!), [100, 200]);
  deepStrictEqual(Array.from(out[1]!), [50, 60]);
});
await check("COMP: missing fluorochrome column refuses by name", () => {
  throwsWith(
    () =>
      compensateFluorochromeColumns(
        [new Float32Array([100, 200])],
        ["CD4", "CD8"],
        ["CD4", "CD8"],
        [[1, 0], [0, 1]],
      ),
    "needs a column",
  );
});
await check("CONTROL: ordinary compensation values unchanged", () => {
  const out = compensateColumns(
    [new Float32Array([100, 200]), new Float32Array([50, 60])],
    ["CD4", "CD8"],
    ["CD4", "CD8"],
    [[1, 0.1], [0.2, 1]],
  );
  // inverse of [[1,.1],[.2,1]] = 1/0.98 [[1,-.1],[-.2,1]];
  // out[i] = sum_j col_j * inv[j][i]
  ok(near(out[0]![0]!, (100 - 0.2 * 50) / 0.98, 1e-6), `CD4[0]=${out[0]![0]}`);
  ok(near(out[1]![1]!, (-0.1 * 200 + 60) / 0.98, 1e-6), `CD8[1]=${out[1]![1]}`);
});

// ── Workspace legacy round-trip differential (control) ──────────────────
await check("CONTROL: build->parse round-trip keeps ordinary transforms/parameters", () => {
  const sample: FlowSampleRef = {
    sampleId: "s1",
    sourcePath: "/tmp/a.fcs",
    sourceKind: "fcs",
    name: "S1",
    eventCount: 100,
    parameters: [{ name: "CD4" }, { name: "CD8" }, { name: "CD3" }, { name: "CD56" }],
    transforms: [
      { parameter: "CD4", kind: "log", params: { T: 262144, M: 4.5 } },
      { parameter: "CD8", kind: "logicle", params: { T: 262144, W: 0.5, M: 4.5, A: 0 } },
      { parameter: "CD3", kind: "arcsinh", params: { T: 262144, M: 4.5, A: 0 } },
      { parameter: "CD56", kind: "linear", params: { T: 262144, A: 0 } },
    ] as FlowSampleRef["transforms"],
    gating: { populations: [{ id: "root", name: "All", parentId: null }] },
  };
  const built = buildFlowWorkspace({ samples: [{ sample }], modDate: "Thu Aug 20 12:19:04 EDT 2020" });
  const back = parseFlowWorkspace(built.xml);
  deepStrictEqual(back.samples[0]!.sample.parameters.map((p) => p.name), ["CD4", "CD8", "CD3", "CD56"]);
  deepStrictEqual(
    back.samples[0]!.sample.transforms?.map((t) => `${t.parameter}:${t.kind}`),
    ["CD4:log", "CD8:logicle", "CD3:arcsinh", "CD56:linear"],
  );
});

function kw(n: string, v: string): string {
  return `<Keyword name="${n}" value="${v}"/>`;
}
function wspDoc(keywordsXml: string): string {
  return `<?xml version="1.0"?><Workspace><SampleList><Sample><DataSet uri="file:///tmp/a.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode><Keywords>${keywordsXml}</Keywords></Sample></SampleList></Workspace>`;
}

console.log(`\nplane16b/c: ${pass} passed / ${fail} failed`);
if (fail > 0) process.exit(1);
