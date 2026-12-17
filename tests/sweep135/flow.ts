/// <reference types="node" />
// Sweep-135 lane pins (flow): the sweep-134 arcsinh pin made relative
// (it was vacuous at its own scale), FCS export reserved device stem
// with an extension, .wsp ellipsoid display-scale over/underflow
// before normalisation, arcsinh subnormal intermediate (x/T forward,
// sinh(p) inverse), .wsp whitespace-only canonical name rescue, and
// the seq-551 nested walk seeing .tsx/.mts. Standalone:
//   node --import tsx tests/sweep135/flow.ts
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
// Relative comparison (sweep 135): an absolute floor of 1 made every
// sub-1 expectation pass at any value, including 0.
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
// A linear display transform with derivative 1/maxRange at the centre.
const linear = (param: string, maxRange: string) =>
  `<linear maxRange="${maxRange}" minRange="0"><parameter name="${param}"/></linear>`;
const transforms = (inner: string) => `<Transformations>${inner}</Transformations>`;

// ── 1. The sweep-134 arcsinh pin, relative: it must reject 0 and the
// pre-fix 52%-high value, not just accept the right one.
await pin("arcsinh subnormal-ratio inverse pin is relative, not vacuous", () => {
  const t = resolveTransform("arcsinh", { T: 1e308, M: 4.5, A: 0 });
  const v = invertTransformValue(t, 1000 * Number.MIN_VALUE);
  ok(nearRel(v, 3.2378612996647404e-16), `inverse ${v}`);
  ok(!nearRel(0, 3.2378612996647404e-16), "0 must not pass");
  ok(!nearRel(4.94e-16, 3.2378612996647404e-16), "the pre-fix 52%-high value must not pass");
  strictEqual(invertTransformValue(t, 0), 0);
});
await pin("CONTROL wsp symmetric small covariance reads a circle of radius 1e-6, relative", () => {
  const pred = ellipseOf(wspEllipse("1e-12", "0", "0", "1e-12"));
  ok(nearRel(pred.rx, 1e-6) && nearRel(pred.ry, 1e-6), `radii ${pred.rx}, ${pred.ry}`);
  ok(!nearRel(0, 1e-6), "0 must not pass for a 1e-6 radius");
});

// ── 2. FCS export name: reserved device stem with an extension
await pin("fcsExportFileName reserved device stem escapes with any extension", () => {
  strictEqual(fcsExportFileName("CON.txt"), "_CON.txt.fcs");
  strictEqual(fcsExportFileName("com1.txt"), "_com1.txt.fcs");
  strictEqual(fcsExportFileName("aux.tar"), "_aux.tar.fcs");
  strictEqual(fcsExportFileName("LPT9.fcs"), "_LPT9.fcs.fcs");
});
await pin("CONTROL fcsExportFileName device-like and ordinary names unchanged", () => {
  strictEqual(fcsExportFileName("CONSOLE.txt"), "CONSOLE.txt.fcs");
  strictEqual(fcsExportFileName("CON", "CD4"), "CON - CD4.fcs");
  strictEqual(fcsExportFileName("Fixture A", "CD4 hi"), "Fixture A - CD4 hi.fcs");
});

// ── 3. WSP ellipse: display-scale multiplication must not over/underflow
// before normalisation (sx=sy=10 at maxRange 0.1; 1e-5 at 100000).
await pin("wsp ellipse cov 1e308 under sx=sy=10 keeps finite radius 1e155", () => {
  const pred = ellipseOf(
    wspEllipse("1e308", "0", "0", "1e308", transforms(linear("CD4", "0.1") + linear("CD8", "0.1"))),
  );
  ok(nearRel(pred.rx, 1e155) && nearRel(pred.ry, 1e155), `radii ${pred.rx}, ${pred.ry}`);
});
await pin("wsp ellipse cov 1e-320 under sx=sy=1e-5 keeps radius 1e-165", () => {
  const pred = ellipseOf(
    wspEllipse("1e-320", "0", "0", "1e-320", transforms(linear("CD4", "100000") + linear("CD8", "100000"))),
  );
  // 1e-320 is subnormal: the parsed double is already 1.1e-5 relative
  // off the decimal, so the exact expectation is sqrt(parsed) * sx,
  // not the decimal 1e-165 (which no double covariance can produce).
  const want = Math.sqrt(Number("1e-320")) * 1e-5;
  ok(nearRel(pred.rx, want) && nearRel(pred.ry, want), `radii ${pred.rx}, ${pred.ry}`);
});
await pin("wsp ellipse one transformed axis at each extreme keeps both radii", () => {
  // sx=10, sy=1: s11 overflowed unscaled; radii 1e155 and 1.
  const big = ellipseOf(wspEllipse("1e308", "0", "0", "1", transforms(linear("CD4", "0.1"))));
  ok(nearRel(big.rx, 1e155) && nearRel(big.ry, 1), `radii ${big.rx}, ${big.ry}`);
  // sx=1e-5, sy=1: s11 underflowed to 0 unscaled; radii 1 (y, major)
  // and 1e-165 (x, minor), rotated 90 degrees.
  const small = ellipseOf(wspEllipse("1e-320", "0", "0", "1", transforms(linear("CD4", "100000"))));
  ok(nearRel(small.rx, 1) && nearRel(small.ry, Math.sqrt(Number("1e-320")) * 1e-5), `radii ${small.rx}, ${small.ry}`);
  ok(Math.abs((small.rotation ?? 0) - 90) < 1e-9, `rotation ${small.rotation}`);
});
await pin("CONTROL wsp ellipse ordinary transformed covariance unchanged", () => {
  const pred = ellipseOf(wspEllipse("4", "0", "0", "1", transforms(linear("CD4", "0.5") + linear("CD8", "0.5"))));
  ok(nearRel(pred.rx, 4) && nearRel(pred.ry, 2), `radii ${pred.rx}, ${pred.ry}`);
});

// ── 4. Arcsinh forward: subnormal x/T intermediate, normal arg
await pin("arcsinh x=1e-10 T=1e308 M=130 subnormal intermediate is exact, not 1.3e-6 low", () => {
  const t = resolveTransform("arcsinh", { T: 1e308, M: 130, A: 0 });
  const v = applyTransformValue(t, 1e-10);
  ok(nearRel(v, 1.6703633919355422e-191), `forward ${v}`);
  strictEqual(applyTransformValue(t, 0), 0);
});
await pin("CONTROL ordinary arcsinh still maps T to display 1 and back", () => {
  const t = resolveTransform("arcsinh", { T: 262144, M: 4.5, A: 0 });
  ok(Math.abs(applyTransformValue(t, 262144) - 1) < 1e-9, "T maps to display 1");
  ok(nearRel(invertTransformValue(t, 1), 262144), "display 1 inverts to T");
});

// ── 5. WSP whitespace-only canonical name rescues like its companions
await pin("wsp whitespace canonical name rescues the filled duplicate spelling", () => {
  const r = parseFlowWorkspace(
    wspDoc(kw("$PAR", "1") + kw("$P1N", " ") + kw("$P01N", "CD4") + kw("$P1S", " ") + kw("$P01S", "FITC")),
  );
  const param = r.samples[0]!.sample.parameters[0]!;
  strictEqual(param.name, "CD4");
  strictEqual(param.stain, "FITC");
  strictEqual(
    r.warnings.filter((w) => w.includes("conflictingly")).length,
    0,
    `no conflict warning for a blank spelling: ${r.warnings.join(" | ")}`,
  );
});
await pin("CONTROL wsp filled canonical name beside a blank duplicate is unchanged", () => {
  const r = parseFlowWorkspace(wspDoc(kw("$PAR", "1") + kw("$P1N", "CD4") + kw("$P01N", " ")));
  strictEqual(r.samples[0]!.sample.parameters[0]!.name, "CD4");
  strictEqual(r.warnings.filter((w) => w.includes("conflictingly")).length, 0);
});

// ── 6. seq-551 nested walk sees .tsx/.mts (source assertion: the walk
// itself runs inside checks.ts, which this pin cannot invoke piecemeal)
await pin("checks.ts walkNested matches .ts/.tsx/.mts, not .ts only", () => {
  const checks = readFileSync(new URL("../checks.ts", import.meta.url), "utf8");
  ok(
    checks.includes("/\\.(ts|tsx|mts)$/.test(entry.name)"),
    "walkNested must match .tsx/.mts nested pins and helpers",
  );
  ok(
    !checks.includes('entry.name.endsWith(".ts") && rel.split'),
    "the .ts-only nested walk must not come back",
  );
});

console.log(`sweep135/flow: ${passed} pins passed`);
