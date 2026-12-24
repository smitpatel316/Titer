/// <reference types="node" />
// Round 25 Lane B: next-hotspot behaviour pins on the 2.7.3 base
// (312730da), after R24 Lane B (#346: prism ZIP loader, dataset
// grouping, transpose family, mcp-graphs layout/floating-note, gating
// setPopulationPredicate) and R23 Lane C (#335: prism-write shapes,
// wsp-reader warning branches, prism.ts pure helpers, calcvars,
// mcp-graphs drawing, store helpers). Targets are the residual
// branches of the three R25 candidate files that those lanes did not
// serve, picked by an exported-vs-tested inventory (direct test-file
// mentions, checks.ts excluded) plus distinctive-warning greps:
//   - src/flow/wsp-reader.ts deeper parser paths (the file is 0% in
//     the served TS coverage set and #335 pinned only its warning
//     branches B1-B11): biex/unknown/log transform mapping, wsp
//     QuadrantGate/PolygonGate happy paths, the generic
//     could-not-be-read gate refusals, slash-path booleans, keyword
//     fallbacks and the XML parser residuals. Two FIX rows pin real
//     defects found by probing (double-decoded character references;
//     a present-but-non-numeric rectangle bound silently read as an
//     open side, widening the gate with no warning).
//   - src/flow/gating.ts beyond setPopulationPredicate: the tree ops
//     are saturated (plane18/g, plane19/g, plane22/c), so only the
//     predicate-evaluator residuals are pinned — polygon boundary
//     inclusivity (pointInPolygon's on-edge branch had zero direct
//     pins), a boundless range, a 45-degree ellipse, and
//     createPopulation's empty-name refusal.
//   - src/lib/prism.ts beyond the ZIP loader (#346) and pure helpers
//     (#335): formatReport's conditional lines (regenerable-graph
//     singular/plural, unnamed sheets, the either-side Ignored line,
//     issue prefixes), pinned as exact full strings. #347's prism
//     hunks (replicate-range ceiling, declared-columns layout
//     refusal) are deliberately untouched.
// Deliberately NOT duplicated: #335 B1-B11 wsp warnings, plane12/d
// synthetic-name/URI/20k-chain rows, plane13/c Low41/Low42 rectangle
// and ellipse rows, plane16b/c keyword-spelling rows, sweep127-135
// wsp/gating rows, plane18/g + plane19/g + plane22/c gating rows.
// Held: evaluateGatesInRust (mock.module needs node:test, held since
// #324), Gating-ML import/export remainders (multi-plane saturated),
// full TS/Rust suites (disk below 20 GiB at every decision point).
// Synthetic data only (hand-built workspaces, injected columns).
// Standalone: node --import tsx tests/plane25/b.ts
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { FLOW_TRANSFORM_CONVENTION_CURRENT } from "../../src/flow/transforms";
import { createPopulation, evaluatePredicate } from "../../src/flow/gating";
import type { FlowPopulationPredicate, FlowPopulationRef } from "../../src/flow/sample";
import { formatReport } from "../../src/lib/prism";
import type { ConvertReport } from "../../src/lib/prism";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`ok ${passed + failed} - ${name}`);
  } else {
    failed++;
    failures.push(detail ? `${name} (${detail})` : name);
    console.log(`FAIL ${passed + failed} - ${name}${detail ? ` :: ${detail}` : ""}`);
  }
}
function throwsCheck(name: string, fn: () => unknown, re: RegExp): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(name, re.test(msg), `threw: ${msg}`);
  }
}
const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const J = (v: unknown): string => JSON.stringify(v);

const kw = (n: string, v: string): string => `<Keyword name="${n}" value="${v}"/>`;
const wspDoc = (inner: string, extra = "", keywords?: string): string =>
  `<Workspace version="20.0"><SampleList><Sample><DataSet uri="file:///data/s.fcs"/>${extra}` +
  `<SampleNode name="S1"><Subpopulations>${inner}</Subpopulations></SampleNode>` +
  `<Keywords>${keywords ?? kw("$P1N", "CD4") + kw("$P2N", "CD8")}</Keywords></Sample></SampleList></Workspace>`;
const popOf = (xml: string, name: string): FlowPopulationRef | undefined =>
  parseFlowWorkspace(xml).samples[0]?.sample.gating?.populations.find((p) => p.name === name);

// ── A: wsp XML parser residuals ─────────────────────────────────────────
throwsCheck(
  "A1 mismatched close tag refuses naming both elements",
  () => parseFlowWorkspace(`<Workspace><SampleList></Workspace>`),
  /<\/Workspace> closes <SampleList>/,
);
{
  const r = parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri='file:///data/s.fcs'/><SampleNode name='S1'><Subpopulations/></SampleNode><Keywords>${kw("$P1N", "CD4")}</Keywords></Sample></SampleList></Workspace>`,
  );
  check(
    "A2 single-quoted attribute values parse like double-quoted ones",
    r.samples[0]?.sample.name === "S1" && r.samples[0]?.sample.sourcePath === "/data/s.fcs",
    J(r.samples[0]?.sample),
  );
}
check(
  "A3 hex character reference in an attribute decodes",
  popOf(wspDoc(`<Population name="A&#x42;C"/>`), "ABC") !== undefined,
);
throwsCheck(
  "A4 stray slash in a start tag refuses as a malformed attribute (no hang)",
  () => parseFlowWorkspace(`<Workspace / ></Workspace>`),
  /malformed attribute in <Workspace>/,
);
check(
  "A5 FIX character references decode in one pass (&#x26;#65; stays literal, never cascades to A)",
  popOf(wspDoc(`<Population name="X&#x26;#65;Y"/>`), "X&#65;Y") !== undefined,
  J(parseFlowWorkspace(wspDoc(`<Population name="X&#x26;#65;Y"/>`)).samples[0]?.sample.gating?.populations),
);
{
  let a6: boolean;
  let a6Detail = "";
  try {
    a6 = popOf(wspDoc(`<Population name="X&#x26;#55296;Y"/>`), "X&#55296;Y") !== undefined;
  } catch (err) {
    a6 = false;
    a6Detail = err instanceof Error ? err.message : String(err);
  }
  check("A6 FIX an escaped numeric reference naming a surrogate stays literal text instead of throwing", a6, a6Detail);
}

// ── B: wsp transform mapping ────────────────────────────────────────────
{
  const r = parseFlowWorkspace(wspDoc(`<Population name="P"/>`, `<Transformations><biex maxRange="262144" width="-100" pos="4.4185" neg="0"><parameter name="CD4"/></biex></Transformations>`));
  check(
    "B1 biex width=-100 maps to logicle W=1 with the approximation warning (T/M/A carried)",
    eq(r.samples[0]?.sample.transforms, [
      { parameter: "CD4", kind: "logicle", params: { T: 262144, W: 1, M: 4.4185, A: 0, convention: FLOW_TRANSFORM_CONVENTION_CURRENT } },
    ]) &&
      eq(r.warnings, [
        `Sample "S1": FlowJo biex transform on "CD4" approximated as logicle (T=262144, W=1, M=4.4185, A=0) — agreement ~1e-3 of display scale.`,
      ]),
    J(r.samples[0]?.sample.transforms) + J(r.warnings),
  );
}
{
  const r = parseFlowWorkspace(wspDoc(`<Population name="P"/>`, `<Transformations><biex width="20"><parameter name="CD4"/></biex></Transformations>`));
  check(
    "B2 biex with a positive width falls back to W=0.5 and the documented defaults",
    eq(r.samples[0]?.sample.transforms?.[0]?.params, { T: 262144, W: 0.5, M: 4.5, A: 0, convention: FLOW_TRANSFORM_CONVENTION_CURRENT }),
    J(r.samples[0]?.sample.transforms),
  );
}
{
  const xml = wspDoc(
    `<Population name="P"><Gate><RectangleGate><dimension name="CD4" min="5" max="9"/></RectangleGate></Gate></Population>`,
    `<Transformations><superlog><parameter name="CD4"/></superlog></Transformations>`,
  );
  const r = parseFlowWorkspace(xml);
  check(
    "B3 unknown transform tag is skipped with a warning and its gate bounds read as data space",
    r.samples[0]?.sample.transforms === undefined &&
      eq(r.warnings, [`Sample "S1": transform "superlog" on "CD4" is not supported — skipped, gate coordinates on it read as data space.`]) &&
      eq(popOf(xml, "P")?.predicate, { kind: "range", param: "CD4", min: 5, max: 9 }),
    J(r.warnings) + J(popOf(xml, "P")?.predicate),
  );
}
{
  const r = parseFlowWorkspace(wspDoc(`<Population name="P"/>`, `<Transformations><logicle><parameter name="CD4"/></logicle></Transformations>`));
  check(
    "B4 logicle with no attributes takes the documented defaults and the current convention stamp",
    eq(r.samples[0]?.sample.transforms, [
      { parameter: "CD4", kind: "logicle", params: { T: 262144, W: 0.5, M: 4.5, A: 0, convention: FLOW_TRANSFORM_CONVENTION_CURRENT } },
    ]) && eq(r.warnings, []),
    J(r.samples[0]?.sample.transforms),
  );
}
{
  const r = parseFlowWorkspace(wspDoc(`<Population name="P"/>`, `<Transformations><log offset="10" decades="4"><parameter name="CD4"/></log></Transformations>`));
  check(
    "B5 log offset/decades map to T = offset * 10^decades at floor 0",
    eq(r.samples[0]?.sample.transforms?.[0]?.params, { M: 4, T: 100000, floor: 0, convention: FLOW_TRANSFORM_CONVENTION_CURRENT }),
    J(r.samples[0]?.sample.transforms),
  );
}
{
  const r = parseFlowWorkspace(wspDoc(`<Population name="P"/>`, `<Transformations><log offset="10" decades="3" titer:base="2" titer:floor="0.25"><parameter name="CD4"/></log></Transformations>`));
  check(
    "B6 log titer base/floor ride along (T = offset * base^decades, floor carried)",
    eq(r.samples[0]?.sample.transforms?.[0]?.params, { M: 3, T: 80, floor: 0.25, base: 2, convention: FLOW_TRANSFORM_CONVENTION_CURRENT }),
    J(r.samples[0]?.sample.transforms),
  );
}
{
  const r = parseFlowWorkspace(wspDoc(`<Population name="P"/>`, `<Transformations><log decades="2"><parameter name="CD4"/></log></Transformations>`));
  check(
    "B7 log without an offset keeps the legacy floor form (M + floor, no T)",
    eq(r.samples[0]?.sample.transforms?.[0]?.params, { M: 2, floor: 0, convention: FLOW_TRANSFORM_CONVENTION_CURRENT }),
    J(r.samples[0]?.sample.transforms),
  );
}
{
  const r = parseFlowWorkspace(
    wspDoc(`<Population name="P"/>`, `<Transformations><logicle T="100"><parameter name="CD4"/></logicle><linear maxRange="7"><parameter name="Comp-CD4"/></linear></Transformations>`),
  );
  check(
    "B8 a Comp- duplicate of the bare transform entry is dropped (first entry wins)",
    eq(r.samples[0]?.sample.transforms, [
      { parameter: "CD4", kind: "logicle", params: { T: 100, W: 0.5, M: 4.5, A: 0, convention: FLOW_TRANSFORM_CONVENTION_CURRENT } },
    ]) && eq(r.warnings, []),
    J(r.samples[0]?.sample.transforms),
  );
}
{
  const r = parseFlowWorkspace(wspDoc(`<Population name="P"/>`, `<Transformations><logicle W="99"><parameter name="CD4"/></logicle></Transformations>`));
  check(
    "B9 a transform whose parameters refuse to resolve is skipped with the resolver's reason",
    r.samples[0]?.sample.transforms === undefined &&
      eq(r.warnings, [`Sample "S1": transform on "CD4" skipped (Transform parameter “W” must lie in [0, M/2] = [0, 2.25] (got 99).).`]),
    J(r.warnings),
  );
}

// ── C: wsp gate happy paths + generic refusals ──────────────────────────
const quadrantGate = (quadrants: number, xValue = "5"): string =>
  `<Population name="Q"><Gate><QuadrantGate>` +
  `<divider id="dx"><fcs-dimension name="CD4"/><value>${xValue}</value></divider>` +
  `<divider id="dy"><fcs-dimension name="CD8"/><value>7</value></divider>` +
  `<Quadrant><position divider_ref="dx" location="9"/><position divider_ref="dy" location="3"/></Quadrant>`.repeat(quadrants) +
  `</QuadrantGate></Gate></Population>`;
check(
  "C1 wsp QuadrantGate reads divider text + positions into the Q4 quadrant predicate",
  eq(popOf(wspDoc(quadrantGate(1)), "Q")?.predicate, { kind: "quadrant", xParam: "CD4", yParam: "CD8", xThreshold: 5, yThreshold: 7, quadrant: "Q4" }),
  J(popOf(wspDoc(quadrantGate(1)), "Q")?.predicate),
);
{
  const xml = wspDoc(quadrantGate(2));
  const r = parseFlowWorkspace(xml);
  check(
    "C2 wsp QuadrantGate carrying two quadrants warns and reads only the first",
    eq(r.warnings, [`Sample "S1": quadrant gate "Q" carries 2 quadrants — only the first is read.`]) &&
      eq(popOf(xml, "Q")?.predicate, { kind: "quadrant", xParam: "CD4", yParam: "CD8", xThreshold: 5, yThreshold: 7, quadrant: "Q4" }),
    J(r.warnings),
  );
}
check(
  "C3 a CDATA divider value reads like plain text (Q1 here)",
  eq(popOf(wspDoc(quadrantGate(1, "<![CDATA[5]]>").replace(`location="3"`, `location="99"`)), "Q")?.predicate, {
    kind: "quadrant", xParam: "CD4", yParam: "CD8", xThreshold: 5, yThreshold: 7, quadrant: "Q1",
  }),
  J(popOf(wspDoc(quadrantGate(1, "<![CDATA[5]]>").replace(`location="3"`, `location="99"`)), "Q")?.predicate),
);
{
  const xml = wspDoc(
    `<Population name="G"><Gate><PolygonGate><dimension name="CD4"/><dimension name="CD8"/>` +
      `<vertex><coordinate value="2"/><coordinate value="4"/></vertex>` +
      `<vertex><coordinate value="6"/><coordinate value="8"/></vertex>` +
      `<vertex><coordinate value="10"/><coordinate value="12"/></vertex></PolygonGate></Gate></Population>`,
    `<Transformations><linear maxRange="2" minRange="0"><parameter name="CD4"/></linear></Transformations>`,
  );
  check(
    "C4 wsp PolygonGate vertices forward-transform through their parameter transforms",
    eq(popOf(xml, "G")?.predicate, { kind: "polygon", xParam: "CD4", yParam: "CD8", vertices: [[1, 4], [3, 8], [5, 12]] }),
    J(popOf(xml, "G")?.predicate),
  );
}
{
  const cases: [string, string, string][] = [
    ["C5 a 3-dimension RectangleGate", `<Population name="P"><Gate><RectangleGate><dimension name="CD4" min="1"/><dimension name="CD8" min="1"/><dimension name="CD4" max="9"/></RectangleGate></Gate></Population>`, "P"],
    ["C6 a 2-vertex PolygonGate", `<Population name="G"><Gate><PolygonGate><dimension name="CD4"/><dimension name="CD8"/><vertex><coordinate value="1"/><coordinate value="2"/></vertex><vertex><coordinate value="3"/><coordinate value="4"/></vertex></PolygonGate></Gate></Population>`, "G"],
    ["C7 an asymmetric-covariance EllipsoidGate", `<Population name="E"><Gate><EllipsoidGate><dimension name="CD4"/><dimension name="CD8"/><mean><coordinate value="0"/><coordinate value="0"/></mean><covarianceMatrix><row><entry value="4"/><entry value="1"/></row><row><entry value="2"/><entry value="1"/></row></covarianceMatrix><distanceSquare value="1"/></EllipsoidGate></Gate></Population>`, "E"],
  ];
  for (const [label, inner, name] of cases) {
    const xml = wspDoc(inner);
    const r = parseFlowWorkspace(xml);
    const tag = name === "P" ? "RectangleGate" : name === "G" ? "PolygonGate" : "EllipsoidGate";
    check(
      `${label} keeps its population predicate-less with the generic warning`,
      popOf(xml, name)?.predicate === undefined &&
        eq(r.warnings, [`Sample "S1": gate "${name}" (${tag}) could not be read — population kept without a predicate.`]),
      J(r.warnings),
    );
  }
}
{
  const xml = wspDoc(`<Population name="P"><Gate><RectangleGate><dimension name="CD4"/><dimension name="CD8"/></RectangleGate></Gate></Population>`);
  const r = parseFlowWorkspace(xml);
  check(
    "C8 a 2-D rectangle with no bound on either dimension drops loudly instead of widening",
    popOf(xml, "P")?.predicate === undefined &&
      eq(r.warnings, [`Sample "S1": gate "P" (RectangleGate) has no bounds on either dimension — population kept without a predicate.`]),
    J(r.warnings),
  );
}
{
  const xml = wspDoc(
    `<Population name="E"><Gate><EllipsoidGate><dimension name="CD4"/><dimension name="CD8"/><mean><coordinate value="0"/><coordinate value="0"/></mean>` +
      `<covarianceMatrix><row><entry value="4"/><entry value="0"/></row><row><entry value="0"/><entry value="1"/></row></covarianceMatrix></EllipsoidGate></Gate></Population>`,
  );
  check(
    "C9 an EllipsoidGate without distanceSquare uses 1 (axis radii 2 x 1, no rotation key)",
    eq(popOf(xml, "E")?.predicate, { kind: "ellipse", xParam: "CD4", yParam: "CD8", cx: 0, cy: 0, rx: 2, ry: 1 }),
    J(popOf(xml, "E")?.predicate),
  );
}
{
  const xml = wspDoc(
    `<Population name="Parent"><Subpopulations><Population name="Kid"/></Subpopulations></Population><Population name="Other"/>` +
      `<OrNode name="Either"><Dependents><Dependent name="Parent/Kid"/><Dependent name="Other"/></Dependents></OrNode>`,
  );
  const pops = parseFlowWorkspace(xml).samples[0]?.sample.gating?.populations ?? [];
  const kid = pops.find((p) => p.name === "Kid");
  const either = pops.find((p) => p.name === "Either");
  check(
    "C10 a slash-path Dependent resolves the nested population (OR over Parent/Kid + Other)",
    kid !== undefined && eq(either?.predicate, { kind: "boolean", op: "or", populationIds: [kid.id, pops.find((p) => p.name === "Other")?.id] }),
    J(either?.predicate),
  );
}
{
  const xml = wspDoc(`<Population name="P"><Gate><RectangleGate><dimension name="CD4" min="abc" max="9"/></RectangleGate></Gate></Population>`);
  const r = parseFlowWorkspace(xml);
  check(
    "C11 FIX a present-but-non-numeric rectangle bound drops the gate loudly instead of silently widening it",
    popOf(xml, "P")?.predicate === undefined &&
      eq(r.warnings, [`Sample "S1": gate "P" (RectangleGate) has a non-numeric bound on "CD4" — population kept without a predicate.`]),
    J(r.warnings) + J(popOf(xml, "P")?.predicate),
  );
}
{
  const xml = wspDoc(`<Population name="P"><Gate><RectangleGate><dimension name="CD4" min="1" max="Infinity"/></RectangleGate></Gate></Population>`);
  const r = parseFlowWorkspace(xml);
  check(
    "C12 FIX a non-finite rectangle bound (max=Infinity in the file) drops the gate the same way",
    popOf(xml, "P")?.predicate === undefined &&
      eq(r.warnings, [`Sample "S1": gate "P" (RectangleGate) has a non-numeric bound on "CD4" — population kept without a predicate.`]),
    J(r.warnings) + J(popOf(xml, "P")?.predicate),
  );
}

// ── D: wsp keywords, counts, compensation ───────────────────────────────
{
  const xml =
    `<Workspace version="20.0"><SampleList><Sample><DataSet uri="file:///data/s.fcs"/>` +
    `<SampleNode name="S1" count="42"><Subpopulations><Population name="P" count="7"/></Subpopulations></SampleNode>` +
    `<Keywords>${kw("$P1N", "CD4")}${kw("$CYT", "Calibur")}${kw("$TIMESTEP", "0.5")}</Keywords></Sample></SampleList></Workspace>`;
  const r = parseFlowWorkspace(xml);
  const s = r.samples[0]?.sample;
  const pops = s?.gating?.populations ?? [];
  const root = pops.find((p) => p.parentId === null);
  const p = pops.find((x) => x.name === "P");
  check(
    "D1 counts key by generated id; $TOT absent falls back to the root count; $CYT/$TIMESTEP carried",
    s?.eventCount === 42 && s?.instrument === "Calibur" && s?.timeStep === 0.5 &&
      root !== undefined && r.samples[0]?.counts[root.id] === 42 &&
      p !== undefined && r.samples[0]?.counts[p.id] === 7 && eq(r.warnings, []),
    J(s) + J(r.samples[0]?.counts),
  );
}
check(
  "D2 a nameless SampleNode takes the decoded URI basename as the sample name",
  parseFlowWorkspace(
    `<Workspace><SampleList><Sample><DataSet uri="file:///data/my%20sample.fcs"/><SampleNode><Subpopulations/></SampleNode><Keywords>${kw("$P1N", "CD4")}</Keywords></Sample></SampleList></Workspace>`,
  ).samples[0]?.sample.name === "my sample.fcs",
);
check(
  "D3 a sample with neither name nor path is named by position (Sample 1)",
  parseFlowWorkspace(
    `<Workspace><SampleList><Sample><SampleNode><Subpopulations/></SampleNode><Keywords>${kw("$P1N", "CD4")}</Keywords></Sample></SampleList></Workspace>`,
  ).samples[0]?.sample.name === "Sample 1",
);
check(
  "D4 a lone $P2N (gap at 1, no $PAR) yields only that parameter",
  eq(
    parseFlowWorkspace(
      `<Workspace><SampleList><Sample><DataSet uri="file:///data/s.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode><Keywords>${kw("$P2N", "CD8")}</Keywords></Sample></SampleList></Workspace>`,
    ).samples[0]?.sample.parameters,
    [{ name: "CD8" }],
  ),
);
{
  const xml = wspDoc(
    `<Population name="P"/>`,
    `<spilloverMatrix prefix="Comp-"><parameters><parameter name="CD4"/><parameter name="CD8"/></parameters>` +
      `<spillover parameter="CD4"><coefficient parameter="CD8" value="0.1"/><coefficient parameter="CD4" value="1"/></spillover>` +
      `<spillover parameter="CD8"><coefficient parameter="CD8" value="1"/><coefficient parameter="CD4" value="0.2"/></spillover></spilloverMatrix>`,
  );
  check(
    "D5 spillover coefficients land by parameter name, not XML position (shuffled entries)",
    eq(parseFlowWorkspace(xml).samples[0]?.sample.compensation, {
      fluorochromes: ["CD4", "CD8"], spillover: [[1, 0.1], [0.2, 1]], source: "file", applied: false,
    }),
    J(parseFlowWorkspace(xml).samples[0]?.sample.compensation),
  );
}

// ── E: gating predicate-evaluator residuals ─────────────────────────────
{
  const square: FlowPopulationPredicate = { kind: "polygon", xParam: "FSC", yParam: "SSC", vertices: [[0, 0], [10, 0], [10, 10], [0, 10]] };
  const at = (x: number, y: number): boolean =>
    evaluatePredicate(square, [Float32Array.from([x]), Float32Array.from([y])], ["FSC", "SSC"], 0);
  check(
    "E1 polygon boundary is inclusive: a vertex point counts inside",
    at(10, 10) === true && at(0, 0) === true,
  );
  check(
    "E2 polygon boundary is inclusive: an edge midpoint counts inside, past the segment end does not",
    at(5, 0) === true && at(15, 0) === false,
  );
  const concave: FlowPopulationPredicate = { kind: "polygon", xParam: "FSC", yParam: "SSC", vertices: [[0, 0], [10, 0], [10, 10], [5, 5], [0, 10]] };
  const atC = (x: number, y: number): boolean =>
    evaluatePredicate(concave, [Float32Array.from([x]), Float32Array.from([y])], ["FSC", "SSC"], 0);
  check(
    "E3 concave polygon: the notch is outside while the body is inside",
    atC(5, 8) === false && atC(5, 2) === true && atC(1, 9) === true,
  );
}
{
  const boundless: FlowPopulationPredicate = { kind: "range", param: "FSC" };
  const cols = [Float32Array.from([5, Infinity, NaN])];
  check(
    "E4 a boundless range accepts every finite event and refuses non-finite ones",
    evaluatePredicate(boundless, cols, ["FSC"], 0) === true &&
      evaluatePredicate(boundless, cols, ["FSC"], 1) === false &&
      evaluatePredicate(boundless, cols, ["FSC"], 2) === false,
  );
}
{
  const rot45: FlowPopulationPredicate = { kind: "ellipse", xParam: "FSC", yParam: "SSC", cx: 0, cy: 0, rx: 10, ry: 1, rotation: 45 };
  const at = (x: number, y: number): boolean =>
    evaluatePredicate(rot45, [Float32Array.from([x]), Float32Array.from([y])], ["FSC", "SSC"], 0);
  check(
    "E5 a 45-degree ellipse: on-axis at 0.9 radii inside, at 1.1 outside, 2 radii along the minor axis outside",
    at(6.364, 6.364) === true && at(7.778, 7.778) === false && at(1.414, -1.414) === false,
  );
}
throwsCheck(
  "E6 createPopulation with an empty name refuses",
  () => createPopulation([{ id: "root", name: "root", parentId: null }], { id: "a", name: "", parentId: "root" }),
  /needs a name/,
);
{
  const out = createPopulation([{ id: "root", name: "root", parentId: null }], { id: "a", name: "A", parentId: "root" });
  check(
    "E7 createPopulation appends a predicate-less population as given",
    out.length === 2 && out[1]?.name === "A" && out[1]?.predicate === undefined,
    J(out[1]),
  );
}

// ── F: prism formatReport exact strings ─────────────────────────────────
const report = (over: Partial<ConvertReport>): ConvertReport => ({
  source: "x.prism",
  prismVersion: "10.0",
  formatVersion: "1",
  tables: [],
  analyses: [],
  analysesUnsupported: [],
  graphsNotTransferred: 0,
  layoutsNotTransferred: 0,
  infoSheets: 0,
  infoSheetNames: [],
  orphanSheetsIgnored: 0,
  unreferencedTablesIgnored: 0,
  issues: [],
  ...over,
});
check(
  "F1 formatReport of an empty conversion is exactly the three header lines",
  formatReport(report({})) ===
    `Converted “x.prism” (Prism 10.0, format 1).\nTables transferred: 0\nAnalyses transferred: 0`,
  formatReport(report({})),
);
check(
  "F2 formatReport full house: unsupported join, singular regenerable graph, both-counts Ignored line, issue prefixes",
  formatReport(report({
    tables: ["T1", "T2"],
    analyses: ["A1"],
    analysesUnsupported: ["U1", "U2"],
    graphsNotTransferred: 2,
    graphNamesNotTransferred: ["G1", "G2"],
    regenerableGraphs: 1,
    layoutsNotTransferred: 1,
    layoutNamesNotTransferred: ["L1"],
    infoSheets: 2,
    infoSheetNames: ["I1"],
    orphanSheetsIgnored: 0,
    unreferencedTablesIgnored: 3,
    issues: [{ severity: "error", message: "boom" }, { severity: "warning", message: "careful" }],
  })) ===
    `Converted “x.prism” (Prism 10.0, format 1).\n` +
      `Tables transferred: 2 — T1, T2\n` +
      `Analyses transferred: 1 — A1\n` +
      `Analyses not transferred: U1; U2\n` +
      `Graphs not transferred: 2 — G1, G2 — re-create in Titer (graph data is stored in a binary format Prism does not document). Regenerate graphs… can rebuild the auto-created one.\n` +
      `Layouts not transferred: 1 — L1 — Regenerate graphs… can rebuild each as a figure when its graphs regenerate.\n` +
      `Info sheets transferred: 2 — I1.\n` +
      `Ignored: 0 orphan sheet(s) and 3 unreferenced table(s) that document.json doesn't list.\n` +
      `Error: boom\nWarning: careful`,
  formatReport(report({
    tables: ["T1", "T2"], analyses: ["A1"], analysesUnsupported: ["U1", "U2"], graphsNotTransferred: 2,
    graphNamesNotTransferred: ["G1", "G2"], regenerableGraphs: 1, layoutsNotTransferred: 1,
    layoutNamesNotTransferred: ["L1"], infoSheets: 2, infoSheetNames: ["I1"],
    orphanSheetsIgnored: 0, unreferencedTablesIgnored: 3,
    issues: [{ severity: "error", message: "boom" }, { severity: "warning", message: "careful" }],
  })),
);
check(
  "F3 formatReport plural regenerable graphs and unnamed sheets omit their name segments",
  formatReport(report({
    graphsNotTransferred: 3,
    regenerableGraphs: 3,
    layoutsNotTransferred: 2,
    infoSheets: 2,
    orphanSheetsIgnored: 1,
  })) ===
    `Converted “x.prism” (Prism 10.0, format 1).\n` +
      `Tables transferred: 0\n` +
      `Analyses transferred: 0\n` +
      `Graphs not transferred: 3 — re-create in Titer (graph data is stored in a binary format Prism does not document). Regenerate graphs… can rebuild the 3 auto-created ones.\n` +
      `Layouts not transferred: 2 — Regenerate graphs… can rebuild each as a figure when its graphs regenerate.\n` +
      `Info sheets transferred: 2.\n` +
      `Ignored: 1 orphan sheet(s) and 0 unreferenced table(s) that document.json doesn't list.`,
  formatReport(report({ graphsNotTransferred: 3, regenerableGraphs: 3, layoutsNotTransferred: 2, infoSheets: 2, orphanSheetsIgnored: 1 })),
);

console.log(`\nplane25/b: ${passed} passed / ${failed} failed / 0 skipped`);
if (failed > 0) {
  console.log("failures:\n" + failures.map((f) => ` - ${f}`).join("\n"));
}
process.exit(failed > 0 ? 1 : 0);

