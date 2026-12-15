/// <reference types="node" />
// Sweep-127 integration pins for fix/sweep-127-flow-gate-import (+ the
// flow-wsp-parser hang fix it merges with). Standalone:
//   node --import tsx tests/sweep127/flow-gate-import.ts
// Every assertion here FAILS on origin/main (f9a5c271) without the
// cherry-picked sweep commits and passes with them: open/inverted WSP
// rectangle bounds, incomplete WSP compensation, WSP boolean arity and
// cycles, malformed/duplicate/inverted Gating-ML, invalid numeric
// character references, trailing WSP content, and the stray-slash hang.
import { ok, strictEqual } from "node:assert/strict";
import { importGatingMl } from "../../src/flow/gating";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { buildFlowWorkspace } from "../../src/flow/workspace";

let passed = 0;
function pin(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

function wsp(inner: string, extra = ""): string {
  return (
    `<Workspace><SampleList><Sample>` +
    `<DataSet uri="file:/tmp/a.fcs"/>` +
    `<SampleNode name="S1" count="100"><Subpopulations>${inner}</Subpopulations></SampleNode>` +
    `<Keywords><Keyword name="$P1N" value="CD4"/><Keyword name="$P2N" value="CD8"/>` +
    `<Keyword name="$TOT" value="100"/></Keywords>${extra}` +
    `</Sample></SampleList></Workspace>`
  );
}
const pop = (name: string, gate: string) =>
  `<Population name="${name}"><Gate>${gate}</Gate></Population>`;
const rect2 = (d1: string, d2: string) =>
  `<RectangleGate><dimension name="CD4" ${d1}/><dimension name="CD8" ${d2}/></RectangleGate>`;

// ── WSP: open rectangle expands to AND of ranges (never ±Infinity rect)
pin("wsp open 2-D rectangle becomes boolean AND of synthetic ranges", () => {
  const r = parseFlowWorkspace(wsp(pop("OpenRect", rect2('min="10"', 'max="20"'))));
  const pops = r.samples[0].sample.gating!.populations;
  const main = pops.find((p) => p.name === "OpenRect")!;
  strictEqual(main.predicate?.kind, "boolean", "open rect must not persist as ±Infinity rect bounds");
  const ids = (main.predicate as { populationIds: string[] }).populationIds;
  strictEqual(ids.length, 2, "two synthetic operands");
  const operands = ids.map((id) => pops.find((p) => p.id === id)!);
  ok(operands.every((o) => o.predicate?.kind === "range"), "operands are ranges");
  ok(operands.every((o) => o.parentId === pops[0].id), "synthetic operands hang off the root, never the boolean itself");
});

// ── WSP: inverted bounds drop the predicate with a warning
pin("wsp inverted 1-D bounds drop predicate and warn", () => {
  const gate = `<RectangleGate><dimension name="CD4" min="20" max="10"/></RectangleGate>`;
  const r = parseFlowWorkspace(wsp(pop("Inv", gate)));
  const p = r.samples[0].sample.gating!.populations.find((x) => x.name === "Inv")!;
  strictEqual(p.predicate, undefined, "inverted range kept without a predicate");
  ok(r.warnings.some((w) => w.includes("inverted")), `warning names inverted bounds: ${r.warnings.join("; ")}`);
});

// ── WSP: incomplete spillover matrix is skipped, never zero-filled
pin("wsp incomplete spillover matrix skips compensation with a warning", () => {
  const matrix =
    `<spilloverMatrix><parameters><parameter name="CD4"/><parameter name="CD8"/></parameters>` +
    `<spillover parameter="CD4"><coefficient parameter="CD4" value="1"/><coefficient parameter="CD8" value="0.1"/></spillover>` +
    `</spilloverMatrix>`;
  const r = parseFlowWorkspace(wsp("", matrix));
  strictEqual(r.samples[0].sample.compensation, undefined, "missing CD8 row must not zero-fill");
  ok(r.warnings.some((w) => w.includes("incomplete")), `warning names the gap: ${r.warnings.join("; ")}`);
});

// ── WSP: NOT over two populations is refused (kept without predicate)
pin("wsp NOT with two dependents is kept without a predicate", () => {
  const inner =
    pop("A", `<RectangleGate><dimension name="CD4" min="1"/></RectangleGate>`) +
    pop("B", `<RectangleGate><dimension name="CD8" min="1"/></RectangleGate>`) +
    `<NotNode name="NotBoth"><Dependents><Dependent name="A"/><Dependent name="B"/></Dependents></NotNode>`;
  const r = parseFlowWorkspace(wsp(inner));
  const p = r.samples[0].sample.gating!.populations.find((x) => x.name === "NotBoth")!;
  strictEqual(p.predicate, undefined, "NOT arity violation drops the predicate");
  ok(r.warnings.some((w) => w.includes("NOT")), `warning names NOT arity: ${r.warnings.join("; ")}`);
});

// ── WSP: mutually referencing booleans are a cycle — predicates dropped
pin("wsp cyclic boolean gates drop their predicates", () => {
  const inner =
    pop("C", `<RectangleGate><dimension name="CD4" min="1"/></RectangleGate>`) +
    `<AndNode name="CycleA"><Dependents><Dependent name="CycleB"/><Dependent name="C"/></Dependents></AndNode>` +
    `<AndNode name="CycleB"><Dependents><Dependent name="CycleA"/><Dependent name="C"/></Dependents></AndNode>`;
  const r = parseFlowWorkspace(wsp(inner));
  for (const name of ["CycleA", "CycleB"]) {
    const p = r.samples[0].sample.gating!.populations.find((x) => x.name === name)!;
    strictEqual(p.predicate, undefined, `cyclic boolean ${name} must not import`);
  }
  ok(r.warnings.some((w) => w.includes("itself or a descendant")), `warning names the cycle: ${r.warnings.join("; ")}`);
});

// ── WSP parser (merged wsp-parser commit): stray slash refuses, never hangs
pin("wsp stray slash in a tag refuses instead of hanging", () => {
  let err: unknown;
  try {
    parseFlowWorkspace(`<Workspace><SampleList><Sample / ></SampleList></Workspace>`);
  } catch (e) {
    err = e;
  }
  ok(err instanceof Error && /malformed attribute/.test(err.message), `descriptive refusal, got: ${String(err)}`);
});

// ── WSP: invalid numeric character reference is not a raw RangeError
pin("wsp invalid numeric character reference refuses descriptively", () => {
  let err: unknown;
  try {
    parseFlowWorkspace(wsp(pop("A", `<RectangleGate><dimension name="CD4" min="&#x110000;"/></RectangleGate>`)));
  } catch (e) {
    err = e;
  }
  ok(err instanceof Error && !(err instanceof RangeError), "not a raw RangeError");
  ok(/not a valid Unicode code point/.test((err as Error).message), `descriptive message: ${String(err)}`);
});

// ── WSP: trailing content after the root is refused
pin("wsp trailing content after the root element is refused", () => {
  let err: unknown;
  try {
    parseFlowWorkspace(wsp("") + "junk");
  } catch (e) {
    err = e;
  }
  ok(err instanceof Error && /trailing content/.test(err.message), `trailing junk refused: ${String(err)}`);
});

// ── WSP: polygon vertex with missing coordinates drops the predicate loudly
pin("wsp polygon vertex missing a coordinate drops predicate with vertex warning", () => {
  const gate =
    `<PolygonGate><dimension name="CD4"/><dimension name="CD8"/>` +
    `<vertex><coordinate value="1"/><coordinate value="2"/></vertex>` +
    `<vertex><coordinate value="3"/></vertex>` +
    `<vertex><coordinate value="5"/><coordinate value="6"/></vertex></PolygonGate>`;
  const r = parseFlowWorkspace(wsp(pop("Poly", gate)));
  const p = r.samples[0].sample.gating!.populations.find((x) => x.name === "Poly")!;
  strictEqual(p.predicate, undefined, "reshaped polygon must not import");
  ok(r.warnings.some((w) => w.includes("vertex with missing")), `warning names the vertex: ${r.warnings.join("; ")}`);
});

// ── Gating-ML helpers
const HEAD =
  `<?xml version="1.0" encoding="UTF-8"?>\n<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">`;
const TAIL = `</gating:Gating-ML>`;
const dim = (name: string, attrs = "") =>
  `<gating:dimension gating:compensation-ref="uncompensated" ${attrs}><data-type:fcs-dimension data-type:name="${name}"/></gating:dimension>`;

function throwsWith(fn: () => unknown, re: RegExp, label: string): Error {
  try {
    fn();
  } catch (e) {
    const err = e as Error;
    ok(re.test(err.message), `${label}: message matches ${re}: ${err.message}`);
    return err;
  }
  throw new Error(`${label}: expected a throw, got success`);
}

// ── Gating-ML: inverted bounds refuse
pin("gating-ml inverted bounds refuse", () => {
  throwsWith(
    () =>
      importGatingMl(
        HEAD +
          `<gating:RectangleGate gating:id="Inv">${dim("FSC-H", 'gating:min="200" gating:max="100"')}</gating:RectangleGate>` +
          TAIL,
      ),
    /inverted bounds/,
    "inverted",
  );
});

// ── Gating-ML: quadrant missing a position on one divider refuses
pin("gating-ml quadrant missing one divider position refuses", () => {
  throwsWith(
    () =>
      importGatingMl(
        HEAD +
          `<gating:QuadrantGate gating:id="Q">` +
          `<gating:divider gating:id="FL2" gating:compensation-ref="FCS"><data-type:fcs-dimension data-type:name="FL2-H"/><gating:value>12.5</gating:value></gating:divider>` +
          `<gating:divider gating:id="FL4" gating:compensation-ref="FCS"><data-type:fcs-dimension data-type:name="FL4-H"/><gating:value>14.5</gating:value></gating:divider>` +
          `<gating:Quadrant gating:id="Q1"><gating:position gating:divider_ref="FL2" gating:location="15"/></gating:Quadrant>` +
          `</gating:QuadrantGate>` +
          TAIL,
      ),
    /exactly one position/,
    "quadrant coverage",
  );
});

// ── Gating-ML: malformed markup (unquoted attribute) refuses, never half-reads
pin("gating-ml unquoted attribute refuses as malformed", () => {
  throwsWith(
    () =>
      importGatingMl(
        HEAD + `<gating:RectangleGate gating:id=R1>${dim("FSC-H", 'gating:min="1"')}</gating:RectangleGate>` + TAIL,
      ),
    /Malformed XML/,
    "malformed",
  );
});

// ── Gating-ML: duplicate attribute refuses
pin("gating-ml duplicate attribute refuses", () => {
  throwsWith(
    () =>
      importGatingMl(
        HEAD +
          `<gating:RectangleGate gating:id="R1" gating:id="R2">${dim("FSC-H", 'gating:min="1"')}</gating:RectangleGate>` +
          TAIL,
      ),
    /Duplicate attribute/,
    "duplicate attribute",
  );
});

// ── Gating-ML: invalid numeric character reference is not a raw RangeError
pin("gating-ml invalid numeric character reference refuses descriptively", () => {
  const err = throwsWith(
    () =>
      importGatingMl(
        HEAD +
          `<gating:RectangleGate gating:id="R1"><data-type:custom_info>&#xD800;</data-type:custom_info>${dim("FSC-H", 'gating:min="1"')}</gating:RectangleGate>` +
          TAIL,
      ),
    /not a valid Unicode code point/,
    "numeric reference",
  );
  ok(!(err instanceof RangeError), "not a raw RangeError");
});

// ── Scaling commit: $TIMESTEP round-trips writer → reader (relocated
// from the sweep branch's tests/checks.ts insertion; shared checks.ts
// stays untouched by this lane)
pin("wsp $TIMESTEP round-trips and malformed values warn", () => {
  const timed = buildFlowWorkspace({
    samples: [
      {
        sample: {
          sampleId: "timed",
          sourcePath: "a.fcs",
          sourceKind: "fcs",
          name: "Timed",
          eventCount: 10,
          parameters: [{ name: "CD4" }],
          timeStep: 0.01,
        },
      },
    ],
  });
  strictEqual(parseFlowWorkspace(timed.xml).samples[0].sample.timeStep, 0.01, "$TIMESTEP must round-trip writer → reader");
  const badStep = parseFlowWorkspace(timed.xml.replace('value="0.01"', 'value="-1"'));
  strictEqual(badStep.samples[0].sample.timeStep, undefined, "a non-positive $TIMESTEP is dropped, never trusted");
  ok(badStep.warnings.some((w) => w.includes("$TIMESTEP")), "a malformed $TIMESTEP must warn, not vanish silently");
});

console.log(`flow-gate-import pins: ${passed} passed`);
