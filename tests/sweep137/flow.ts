/// <reference types="node" />
// Sweep-137 lane pins (flow): arcsinh forward subnormal-asinhArg
// quotient (sweep 136 fixed the subnormal divisor but formed the
// numerator in subnormal quanta — T=1, M=5e-324, A=0 read x=1 as
// 0.869 and x=0.01 as 0), WSP ellipse indefinite covariance reading
// as a circle (sweep 136's log|det| lost the determinant's sign),
// duplicate population ids collapsing silently in the stats
// resolver (the unvalidated-caller class plane25/e fixed for
// boolean arity), and the dead second spillover-collapse loop in
// flow.rs whose note string plane25/c pinned vacuously.
// Standalone:
//   node --import tsx tests/sweep137/flow.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { resolvePopulationIndices } from "../../src/flow/stats";
import { applyTransformValue, resolveTransform } from "../../src/flow/transforms";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const nearRel = (a: number, b: number, eps = 1e-9) => Math.abs(a / b - 1) <= eps;

// ── 1. Arcsinh forward: subnormal asinh numerator, O(1) quotient.
// True display at T=1, A=0 is x itself as M → 0.
await pin("arcsinh M=5e-324 A=0 T=1 forward is x, not quantised", () => {
  const t = resolveTransform("arcsinh", { T: 1, M: 5e-324, A: 0 });
  for (const x of [1, 0.25, 0.01, -0.5]) {
    const v = applyTransformValue(t, x);
    ok(nearRel(v, x), `x=${x} forward ${v} (pre-fix 0.869 / 0.434 / 0)`);
  }
  strictEqual(applyTransformValue(t, 0), 0);
});
await pin("CONTROL sweep136 arcsinh subnormal-factor case still exact", () => {
  const t = resolveTransform("arcsinh", { T: 1e-308, M: 5e-324, A: 1e-300 });
  ok(nearRel(applyTransformValue(t, 1), 4.9406564584124658e284), `forward ${applyTransformValue(t, 1)}`);
  const ordinary = resolveTransform("arcsinh", { T: 262144, M: 4.5, A: 0 });
  ok(Math.abs(applyTransformValue(ordinary, 262144) - 1) < 1e-9, "T maps to display 1");
});

// ── 2. WSP ellipse: indefinite covariance must drop, not circle.
const wspDoc = (sampleNodeInner: string) =>
  `<Workspace><SampleList><Sample><DataSet uri="file:/tmp/a.fcs"/>` +
  `<SampleNode name="S1">${sampleNodeInner}</SampleNode>` +
  `<Keywords><Keyword name="$PAR" value="2"/><Keyword name="$P1N" value="CD4"/>` +
  `<Keyword name="$P2N" value="CD8"/></Keywords></Sample></SampleList></Workspace>`;
const wspEllipse = (c11: string, c12: string, c21: string, c22: string) =>
  wspDoc(
    `<Subpopulations><Population name="E"><Gate><EllipsoidGate>` +
      `<dimension><fcs-dimension name="CD4"/></dimension>` +
      `<dimension><fcs-dimension name="CD8"/></dimension>` +
      `<mean><coordinate value="0"/><coordinate value="0"/></mean>` +
      `<covarianceMatrix><row><entry value="${c11}"/><entry value="${c12}"/></row>` +
      `<row><entry value="${c21}"/><entry value="${c22}"/></row></covarianceMatrix>` +
      `<distanceSquare value="1"/></EllipsoidGate></Gate></Population></Subpopulations>`,
  );
const ellipsePop = (xml: string) =>
  parseFlowWorkspace(xml).samples[0]!.sample.gating!.populations.find((p) => p.name === "E")!;
await pin("wsp ellipse indefinite cov diag(1,-1) drops instead of unit circle", () => {
  const pop = ellipsePop(wspEllipse("1", "0", "0", "-1"));
  ok(pop.predicate === undefined, `expected no predicate, got ${JSON.stringify(pop.predicate)}`);
  const pop2 = ellipsePop(wspEllipse("2", "0", "0", "-1"));
  ok(pop2.predicate === undefined, `expected no predicate, got ${JSON.stringify(pop2.predicate)}`);
});
await pin("CONTROL wsp ellipse positive cov diag(4,1) still reads rx=2 ry=1", () => {
  const pop = ellipsePop(wspEllipse("4", "0", "0", "1"));
  ok(pop.predicate?.kind === "ellipse", `expected ellipse, got ${JSON.stringify(pop.predicate)}`);
  if (pop.predicate?.kind === "ellipse") {
    ok(nearRel(pop.predicate.rx, 2) && nearRel(pop.predicate.ry, 1), `radii ${pop.predicate.rx}, ${pop.predicate.ry}`);
  }
});

// ── 3. Stats resolver: duplicate population ids refuse by name.
await pin("resolvePopulationIndices refuses duplicate population ids", () => {
  const cols = [Float32Array.from([1, 2, 3, 4])];
  throws(
    () =>
      resolvePopulationIndices(cols, ["FSC-A"], [
        { id: "all", name: "All events", parentId: null },
        { id: "dup", name: "HI", parentId: "all", predicate: { kind: "range", param: "FSC-A", min: 3 } },
        { id: "dup", name: "LO", parentId: "all", predicate: { kind: "range", param: "FSC-A", max: 2 } },
      ]),
    /Duplicate population id "dup"/,
  );
});
await pin("CONTROL unique ids still resolve", () => {
  const cols = [Float32Array.from([1, 2, 3, 4])];
  const out = resolvePopulationIndices(cols, ["FSC-A"], [
    { id: "all", name: "All events", parentId: null },
    { id: "hi", name: "HI", parentId: "all", predicate: { kind: "range", param: "FSC-A", min: 3 } },
  ]);
  strictEqual(out.get("hi")!.length, 2);
});

// ── 4. flow.rs: dead second spillover collapse gone (source pin:
// the Rust behaviour is pinned in-crate; this guards the vacuous
// note string plane25/c used to assert).
await pin("flow.rs carries one spillover collapse, no dead second loop", () => {
  const flow = readFileSync(new URL("../../src-tauri/src/flow.rs", import.meta.url), "utf8");
  ok(!flow.includes("Dropped duplicate spillover keyword variant(s)"), "dead collapse note must not return");
  ok(flow.includes("with conflicting values — kept the last occurrence"), "live collapse must name conflicts");
});

console.log(`sweep137/flow: ${passed} pins passed`);
