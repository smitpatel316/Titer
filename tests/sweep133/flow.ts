/// <reference types="node" />
// Sweep-133 lane pins (flow): logicle coefficient-overflow refusal,
// arcsinh log-domain evaluation, whole-sample compensation ragged /
// missing / duplicate refusal, wsp duplicate-spelling canonical name
// + companion precedence, workspace duplicate-transform refusal, and
// the resolvable log offset-underflow branch. Standalone:
//   node --import tsx tests/sweep133/flow.ts
import { ok, strictEqual, throws, deepStrictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyTransformValue,
  invertTransformValue,
  resolveTransform,
} from "../../src/flow/transforms";
import { compensateColumns, compensateFluorochromeColumns } from "../../src/flow/compensation";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { buildFlowWorkspace } from "../../src/flow/workspace";
import type { FlowSampleRef } from "../../src/flow/sample";

let passed = 0;
function pin(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

const sample = (over: Partial<FlowSampleRef>): FlowSampleRef => ({
  sampleId: "s1",
  sourcePath: "/tmp/a.fcs",
  sourceKind: "fcs",
  name: "S1",
  eventCount: 100,
  parameters: [{ name: "CD4" }, { name: "CD8" }],
  ...over,
});
const root = { id: "root", name: "All", parentId: null };
const kw = (n: string, v: string) => `<Keyword name="${n}" value="${v}"/>`;
const wspDoc = (keywordsXml: string) =>
  `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
  `<SampleNode name="S1"><Subpopulations/></SampleNode>` +
  `<Keywords>${keywordsXml}</Keywords></Sample></SampleList></Workspace>`;

// ── 1. Logicle: c = ca·a overflow refused, not a constant map
pin("logicle T=1e308 W=0.35 M=0.7 is refused by name (c overflows)", () => {
  throws(() => resolveTransform("logicle", { T: 1e308, W: 0.35, M: 0.7, A: 0 }), /coefficient/);
});
pin("CONTROL logicle T=1e307 W=0.35 M=0.7 resolves and anchors hold", () => {
  const t = resolveTransform("logicle", { T: 1e307, W: 0.35, M: 0.7, A: 0 });
  ok(near(applyTransformValue(t, 1e307), 1), "T maps to display 1");
  ok(near(applyTransformValue(t, 0), 0.5), "0 maps to x1 = (A+W)/(M+A) = 0.5");
  ok(near(invertTransformValue(t, 1), 1e307, 1e-9), "display 1 inverts to T");
});

// ── 2. Arcsinh: log-domain evaluation past multiply-before-divide overflow
pin("arcsinh T=1e308 apply(T) is 1 and invert(1) is T, not Infinity", () => {
  const t = resolveTransform("arcsinh", { T: 1e308, M: 4.5, A: 0 });
  ok(near(applyTransformValue(t, 1e308), 1), `apply(T) must be 1 (got ${applyTransformValue(t, 1e308)})`);
  ok(near(invertTransformValue(t, 1), 1e308), "invert(1) must be T");
});
pin("arcsinh M=300 invert(1.1) is finite ≈2.62e35, not Infinity", () => {
  const t = resolveTransform("arcsinh", { T: 262144, M: 300, A: 0 });
  const v = invertTransformValue(t, 1.1);
  ok(Number.isFinite(v), `invert(1.1) must be finite (got ${v})`);
  ok(near(v, 2.62144e35, 1e-9), `invert(1.1) ≈ 262144·10^30 (got ${v})`);
  ok(near(applyTransformValue(t, v), 1.1), "and it round-trips");
});
pin("CONTROL ordinary arcsinh round-trips unchanged", () => {
  const t = resolveTransform("arcsinh", { T: 262144, M: 4.5, A: 0 });
  ok(near(applyTransformValue(t, 262144), 1), "T maps to display 1");
  ok(near(invertTransformValue(t, applyTransformValue(t, 1000)), 1000), "1000 round-trips");
  ok(near(invertTransformValue(t, applyTransformValue(t, -1000)), -1000), "-1000 round-trips");
});

// ── 3. Compensation: whole-sample ragged / missing / duplicate refusal
pin("compensateColumns ragged non-fluorochrome column refuses by name", () => {
  throws(
    () =>
      compensateColumns(
        [new Float32Array([9]), new Float32Array([100, 200]), new Float32Array([50, 60])],
        ["Time", "CD4", "CD8"],
        ["CD4", "CD8"],
        [[1, 0], [0, 1]],
      ),
    /same number of events: “Time” holds 1 but “CD4” holds 2/,
  );
});
pin("compensateColumns missing non-fluorochrome column refuses by name, not TypeError", () => {
  throws(
    () =>
      compensateColumns(
        [new Float32Array([100, 200]), new Float32Array([50, 60])],
        ["CD4", "CD8", "Time"],
        ["CD4", "CD8"],
        [[1, 0], [0, 1]],
      ),
    /needs a column for parameter “Time”/,
  );
});
pin("compensateColumns duplicate parameter names refuse instead of aliasing", () => {
  throws(
    () =>
      compensateColumns(
        [new Float32Array([100, 200]), new Float32Array([50, 60])],
        ["CD4", "CD4"],
        ["CD4"],
        [[1]],
      ),
    /must not repeat: “CD4”/,
  );
});
pin("CONTROL compensateColumns equal lengths pass through; fluor-only form ignores ragged non-fluor", () => {
  const out = compensateColumns(
    [new Float32Array([9, 10]), new Float32Array([100, 200]), new Float32Array([50, 60])],
    ["Time", "CD4", "CD8"],
    ["CD4", "CD8"],
    [[1, 0], [0, 1]],
  );
  deepStrictEqual(Array.from(out[0]!), [9, 10]);
  deepStrictEqual(Array.from(out[1]!), [100, 200]);
  const fluorOnly = compensateFluorochromeColumns(
    [new Float32Array([9]), new Float32Array([100, 200]), new Float32Array([50, 60])],
    ["Time", "CD4", "CD8"],
    ["CD4", "CD8"],
    [[1, 0], [0, 1]],
  );
  deepStrictEqual(Array.from(fluorOnly[0]!), [100, 200]);
  deepStrictEqual(Array.from(fluorOnly[1]!), [50, 60]);
});

// ── 4. wsp reader: conflicting duplicate spellings prefer canonical name
pin("wsp $P01N=CD3 before $P1N=CD4 yields CD4 with a conflict warning", () => {
  const r = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P01N", "CD3") + kw("$P1N", "CD4")));
  strictEqual(r.samples[0]!.sample.parameters.map((p) => p.name).join(","), "CD4");
  ok(r.warnings.some((w) => /conflictingly/.test(w) && w.includes('"CD4"')), `warning: ${r.warnings.join(" | ")}`);
});
pin("wsp $P1N=CD4 before $P01N=CD3 yields CD4 with a conflict warning", () => {
  const r = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P01N", "CD3")));
  strictEqual(r.samples[0]!.sample.parameters.map((p) => p.name).join(","), "CD4");
  ok(r.warnings.some((w) => /conflictingly/.test(w) && w.includes('"CD4"')), `warning: ${r.warnings.join(" | ")}`);
});
pin("CONTROL lone $P01N reads with no conflict warning; same-value duplicates stay quiet", () => {
  const lone = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P01N", "CD4")));
  strictEqual(lone.samples[0]!.sample.parameters.map((p) => p.name).join(","), "CD4");
  ok(!lone.warnings.some((w) => /conflictingly/.test(w)), "no warning for a lone spelling");
  const same = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P01N", "CD4") + kw("$P1N", "CD4")));
  strictEqual(same.samples[0]!.sample.parameters.length, 1);
  ok(!same.warnings.some((w) => /conflictingly/.test(w)), "no warning when spellings agree");
});

// ── 5. wsp companion precedence unchanged (pre-pass, O(1) lookup)
pin("wsp companion precedence: canonical, then name spelling, then any spelling", () => {
  const byNameSpelling = parseFlowWorkspace(
    wspDoc(kw("$PAR", "1") + kw("$P01N", "CD4") + kw("$P001S", "EARLY") + kw("$P01S", "FITC")),
  );
  strictEqual(byNameSpelling.samples[0]!.sample.parameters[0]!.stain, "FITC");
  const canonical = parseFlowWorkspace(
    wspDoc(kw("$PAR", "1") + kw("$P01N", "CD4") + kw("$P01S", "FITC") + kw("$P1S", "PE")),
  );
  strictEqual(canonical.samples[0]!.sample.parameters[0]!.stain, "PE");
  const thirdOnly = parseFlowWorkspace(
    wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P001S", "APC") + kw("$P001R", "262144")),
  );
  strictEqual(thirdOnly.samples[0]!.sample.parameters[0]!.stain, "APC");
  strictEqual(thirdOnly.samples[0]!.sample.parameters[0]!.range, 262144);
});

// ── 6. Workspace writer: duplicate transforms per parameter refused
pin("duplicate transforms for one parameter refuse the export by name", () => {
  throws(
    () =>
      buildFlowWorkspace({
        samples: [
          {
            sample: sample({
              transforms: [
                { parameter: "CD4", kind: "logicle", params: { T: 262144, W: 0.5, M: 4.5, A: 0, convention: 2 } },
                { parameter: "CD4", kind: "arcsinh", params: { T: 262144, M: 4.5, A: 0, convention: 2 } },
              ],
              gating: { populations: [root] },
            }),
          },
        ],
      }),
    /duplicate transform for parameter "CD4"/,
  );
});
pin("duplicate with an unresolvable first transform still refuses as duplicate", () => {
  throws(
    () =>
      buildFlowWorkspace({
        samples: [
          {
            sample: sample({
              transforms: [
                { parameter: "CD4", kind: "hyperlog", params: { W: 1e-320, convention: 2 } },
                { parameter: "CD4", kind: "logicle", params: { T: 262144, W: 0.5, M: 4.5, A: 0, convention: 2 } },
              ],
              gating: { populations: [root] },
            }),
          },
        ],
      }),
    /duplicate transform for parameter "CD4"/,
  );
});
pin("CONTROL distinct parameters each keep their transform", () => {
  const { xml } = buildFlowWorkspace({
    samples: [
      {
        sample: sample({
          transforms: [
            { parameter: "CD4", kind: "logicle", params: { T: 262144, W: 0.5, M: 4.5, A: 0, convention: 2 } },
            { parameter: "CD8", kind: "arcsinh", params: { T: 262144, M: 4.5, A: 0, convention: 2 } },
          ],
          gating: { populations: [root] },
        }),
      },
    ],
  });
  ok(xml.includes("transforms:logicle") && xml.includes("transforms:fasinh"), "both declarations written");
});

// ── 7. Resolvable log whose .wsp offset underflows: refusal branch
pin("log T=1e-30 M=300 base=10 resolves but its offset underflow refuses export", () => {
  // M·ln(base) ≈ 690.8 ≤ 700, so resolve admits it (unlike the
  // sweep-132 M=400 pin, which hits the earlier resolve refusal);
  // the offset T·base^(−M) = 1e-330 underflows to 0.
  resolveTransform("log", { T: 1e-30, M: 300, base: 10 });
  throws(
    () =>
      buildFlowWorkspace({
        samples: [
          {
            sample: sample({
              parameters: [{ name: "CD4" }],
              transforms: [
                { parameter: "CD4", kind: "log", params: { T: 1e-30, M: 300, base: 10, convention: 2 } },
              ],
              gating: { populations: [root] },
            }),
          },
        ],
      }),
    /no representable \.wsp offset \(T·base\^\(−M\) underflows/,
  );
});
pin("generator script comment documents the full spill matrix", () => {
  const src = readFileSync(new URL("../../scripts/generate-flow-e2e-fcs.py", import.meta.url), "utf8");
  ok(src.includes("2% into APC"), "FITC→APC 2% documented");
  ok(src.includes("APC 1% into FITC"), "APC→FITC 1% documented");
});

console.log(`sweep133/flow: ${passed} pins passed`);
