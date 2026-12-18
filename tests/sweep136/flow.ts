/// <reference types="node" />
// Sweep-136 lane pins (flow): arcsinh inverse subnormal-p quantisation
// (the sweep-134/135 oracle was the implementation's own output),
// arcsinh subnormal sinh(M·ln10) factor, WSP ellipse subnormal
// minor-axis quantisation, FCS reserved-stem gaps (space-before-dot,
// CONIN$/CONOUT$, superscript COM/LPT), WSP whitespace-canonical
// warning wording, and the comp E2E test-infra fixes (mock lookup
// tiers, comp3 (a2) outcome assertions, vacuous svgHas30 / chain
// oracle, headless batch wiring for all four comp specs — parsed
// from the batch array here since checks.ts wiring is the ui lane's).
// Standalone:
//   node --import tsx tests/sweep136/flow.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { fcsExportFileName } from "../../src/flow/fcs-export";
import { applyTransformValue, invertTransformValue, resolveTransform } from "../../src/flow/transforms";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const nearRel = (a: number, b: number, eps = 1e-9) => Math.abs(a / b - 1) <= eps;

const wspDoc = (keywordsXml: string, sampleNodeInner = "<Subpopulations/>", transformsXml = "") =>
  `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
  `<SampleNode name="S1">${sampleNodeInner}</SampleNode>${transformsXml}` +
  `<Keywords>${keywordsXml}</Keywords></Sample></SampleList></Workspace>`;
const kw = (n: string, v: string) => `<Keyword name="${n}" value="${v}"/>`;
const wspEllipse = (c11: string, c12: string, c21: string, c22: string, transformsXml = "") =>
  wspDoc(
    kw("$PAR", "2") + kw("$P1N", "CD4") + kw("$P2N", "CD8"),
    `<Subpopulations><Population name="E"><Gate><EllipsoidGate>` +
      `<dimension><fcs-dimension name="CD4"/></dimension>` +
      `<dimension><fcs-dimension name="CD8"/></dimension>` +
      `<mean><coordinate value="0"/><coordinate value="0"/></mean>` +
      `<covarianceMatrix><row><entry value="${c11}"/><entry value="${c12}"/></row>` +
      `<row><entry value="${c21}"/><entry value="${c22}"/></row></covarianceMatrix>` +
      `<distanceSquare value="1"/></EllipsoidGate></Gate></Population></Subpopulations>`,
    transformsXml,
  );
const ellipseOf = (xml: string) => {
  const r = parseFlowWorkspace(xml);
  const pop = r.samples[0]!.sample.gating!.populations.find((p) => p.name === "E")!;
  if (pop.predicate?.kind !== "ellipse") throw new Error(`expected ellipse, got ${JSON.stringify(pop.predicate)}`);
  return pop.predicate;
};
const linear = (param: string, maxRange: string) =>
  `<linear maxRange="${maxRange}" minRange="0"><parameter name="${param}"/></linear>`;
const transforms = (inner: string) => `<Transformations>${inner}</Transformations>`;

// ── 1. Arcsinh inverse: subnormal p must not quantise before the log
// domain. Oracle is the high-precision value of the exact expression
// at the double inputs; the old pin (3.2378612996647404e-16) was the
// implementation's own quantised output, 3.5e-5 relative high.
await pin("arcsinh subnormal-p inverse matches the high-precision oracle, not the old pin", () => {
  const t = resolveTransform("arcsinh", { T: 1e308, M: 4.5, A: 0 });
  const v = invertTransformValue(t, 1000 * Number.MIN_VALUE);
  ok(nearRel(v, 3.237746596029222e-16), `inverse ${v}`);
  ok(!nearRel(v, 3.2378612996647404e-16), "the quantised pre-fix value must not pass");
  strictEqual(invertTransformValue(t, 0), 0);
});
await pin("arcsinh A≠0 cancellation into a subnormal p is exact", () => {
  // A = 16 quanta, M = 4: A/(M+A) = 4 quanta exactly, so
  // y = A/(M+A) + 1000 quanta has an exact 1000-quantum delta whose
  // p = (M+A)·ln10·delta is subnormal and quantised pre-fix.
  const A = 16 * Number.MIN_VALUE;
  const t = resolveTransform("arcsinh", { T: 1e308, M: 4, A });
  const v = invertTransformValue(t, A / (4 + A) + 1000 * Number.MIN_VALUE);
  ok(nearRel(v, 9.101025619606496e-16), `inverse ${v}`);
});

// ── 2. Arcsinh: subnormal sinh(M·ln10) factor (M = 5e-324, A >> M)
await pin("arcsinh M=5e-324 A=1e-300 forward/inverse match high-precision oracles", () => {
  const t = resolveTransform("arcsinh", { T: 1e-308, M: 5e-324, A: 1e-300 });
  const fwd = applyTransformValue(t, 1);
  ok(nearRel(fwd, 4.9406564584124658e284), `forward ${fwd} (pre-fix 13% low)`);
  const inv = invertTransformValue(t, 4.342944819032518e299);
  ok(nearRel(inv, 1.033027489002169e15), `inverse ${inv} (pre-fix ~15% high)`);
});
await pin("CONTROL arcsinh M=5e-324 A=0 forward is 1e308 (subnormal divisor)", () => {
  const t = resolveTransform("arcsinh", { T: 1e-308, M: 5e-324, A: 0 });
  ok(nearRel(applyTransformValue(t, 1), 1e308), `forward ${applyTransformValue(t, 1)}`);
  strictEqual(applyTransformValue(t, 0), 0);
  strictEqual(invertTransformValue(t, 0), 0);
});
await pin("CONTROL ordinary arcsinh still maps T to display 1 and back", () => {
  const t = resolveTransform("arcsinh", { T: 262144, M: 4.5, A: 0 });
  ok(Math.abs(applyTransformValue(t, 262144) - 1) < 1e-9, "T maps to display 1");
  ok(nearRel(invertTransformValue(t, 1), 262144), "display 1 inverts to T");
});

// ── 3. WSP ellipse: subnormal minor-axis entries / normalised ratios
await pin("wsp ellipse cov=I under sy=1e-160 keeps ry=1e-160, not 5.6e-6 low", () => {
  const pred = ellipseOf(wspEllipse("1", "0", "0", "1", transforms(linear("CD8", "1e160"))));
  ok(nearRel(pred.rx, 1), `rx ${pred.rx}`);
  ok(nearRel(pred.ry, 1e-160), `ry ${pred.ry}`);
});
await pin("wsp ellipse cov diag(1e308,1e-12) keeps ry=1e-6 (subnormal m22 in det)", () => {
  const pred = ellipseOf(wspEllipse("1e308", "0", "0", "1e-12"));
  ok(nearRel(pred.rx, 1e154), `rx ${pred.rx}`);
  ok(nearRel(pred.ry, 1e-6), `ry ${pred.ry}`);
});
await pin("CONTROL wsp ellipse ordinary covariance unchanged", () => {
  const pred = ellipseOf(wspEllipse("4", "0", "0", "1", transforms(linear("CD4", "0.5") + linear("CD8", "0.5"))));
  ok(nearRel(pred.rx, 4) && nearRel(pred.ry, 2), `radii ${pred.rx}, ${pred.ry}`);
});

// ── 4. FCS export name: reserved-stem gaps
await pin("fcsExportFileName space-before-dot, CONIN$/CONOUT$, superscript COM/LPT escape", () => {
  strictEqual(fcsExportFileName("CON .txt"), "_CON .txt.fcs");
  strictEqual(fcsExportFileName("CONIN$"), "_CONIN$.fcs");
  strictEqual(fcsExportFileName("conout$.txt"), "_conout$.txt.fcs");
  strictEqual(fcsExportFileName("COM¹.txt"), "_COM¹.txt.fcs");
  strictEqual(fcsExportFileName("LPT³"), "_LPT³.fcs");
});
await pin("CONTROL fcsExportFileName device-like names unchanged", () => {
  strictEqual(fcsExportFileName("CONSOLE .txt"), "CONSOLE .txt.fcs");
  strictEqual(fcsExportFileName("CONIN"), "CONIN.fcs");
  strictEqual(fcsExportFileName("COM0.txt"), "COM0.txt.fcs");
  strictEqual(fcsExportFileName("Fixture A", "CD4 hi"), "Fixture A - CD4 hi.fcs");
});

// ── 5. WSP whitespace canonical name: warning must not misattribute
await pin("wsp whitespace canonical + conflicting duplicates: warning names no canonical spelling", () => {
  const r = parseFlowWorkspace(
    wspDoc(kw("$PAR", "1") + kw("$P1N", " ") + kw("$P01N", "CD4") + kw("$P001N", "CD3")),
  );
  strictEqual(r.samples[0]!.sample.parameters[0]!.name, "CD4");
  const warning = r.warnings.find((w) => w.includes("conflictingly")) ?? "";
  ok(warning.includes('"CD4"'), `warning ${warning}`);
  ok(!warning.includes("canonical $P1N spelling"), `warning misattributes the rescue: ${warning}`);
});
await pin("CONTROL wsp filled canonical conflict still names the canonical spelling", () => {
  const r = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P01N", "CD3")));
  const warning = r.warnings.find((w) => w.includes("conflictingly")) ?? "";
  ok(warning.includes("from the canonical $P1N spelling"), `warning ${warning}`);
});

// ── 6. Comp E2E test infra (source pins: the specs run headless, the
// mock is not importable piecemeal from node)
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
await pin("mock mirrors production lookup tiers and malformed-winner rule", () => {
  const mock = read("../ui/tauri-internals-mock.ts");
  ok(mock.includes("parts[i].trim().toUpperCase()"), "mock must trim TEXT keys (padded $SPILLOVER)");
  ok(mock.includes("exactTier"), "mock must apply exact-spelling-wins tiers");
  ok(
    mock.includes("spillRaw !== undefined") && mock.includes("values.every(Number.isFinite)"),
    "mock empty/malformed spillover winner must report null, not fall through or fabricate",
  );
});
await pin("comp3 asserts lowercase-$/padded outcomes; (a2) probe and stale headers gone", () => {
  const comp3 = read("../ui/headless-flow-comp3.spec.ts");
  for (const id of ["v-lower-spillover", "v-padded-spillover", "p-exact-then-variant", "u-malformed-winner"]) {
    ok(comp3.includes(id), `comp3 (a) must case ${id}`);
  }
  ok(!comp3.includes("NO outcome assertion"), "comp3 (a2) no-outcome probe must not come back");
  const comp2 = read("../ui/headless-flow-comp2.spec.ts");
  ok(!comp2.includes("production flow-fcs crate reads exact"), "comp2 stale exact-keys header must not come back");
});
await pin("comp svgHas30 asserted; chain oracle uses returned %Parent/%Total, not counts", () => {
  const comp = read("../ui/headless-flow-comp.spec.ts");
  ok(comp.includes("expect(result.svgHas30).toBe(true)"), "svgHas30 must be asserted, not just computed");
  const comp3 = read("../ui/headless-flow-comp3.spec.ts");
  ok(
    comp3.includes('result.freq["FITC+PE+APC+"][1] / 100') &&
      !comp3.includes('result.freq["FITC+PE+APC+"][0] / result.freq["FITC+PE+"][0]'),
    "comp3 chain must multiply returned %Parent values, not count ratios",
  );
});
await pin("headless batch wires all four comp specs (parsed batch array)", () => {
  const runner = read("../../scripts/run-headless-e2e.mjs");
  const batchMatch = /const batch = \[([^\]]*)\]/.exec(runner);
  ok(batchMatch, "run-headless-e2e.mjs must declare a batch array");
  const batch = [...batchMatch![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const spec of [
    "tests/ui/headless-flow-comp.spec.ts",
    "tests/ui/headless-flow-comp2.spec.ts",
    "tests/ui/headless-flow-comp3.spec.ts",
    // Sweep 137: comp4 joined the batch at gate275 but this pin
    // still listed three specs, so dropping comp4 stayed green.
    "tests/ui/headless-flow-comp4.spec.ts",
  ]) {
    ok(batch.includes(spec), `${spec} must be in the default headless batch: ${batch.join(",")}`);
  }
});

console.log(`sweep136/flow: ${passed} pins passed`);
