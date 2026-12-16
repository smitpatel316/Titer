// Lane C (plane13/cr-flow-files) — Round 13 CodeRabbit flow/files/import
// Low burn-down pins. Base: origin/main 6458ce43 (2.6.1 build 74).
// Standalone: node --import tsx tests/plane13/c.ts
// FIX pins fail on base, pass on head. CONTROL pins pass on both.
// test:plane13 wiring is deferred to Atlas at drain (shared
// tests/checks.ts is never edited from a lane branch).
//
// Items: Low38 compensation estimator overflow/non-finite, Low87 FlowJo
// empty-row notes, Low37 $SPILLOVER constraint, Low41 WSP rectangle
// exclusive upper bounds, Low42 ellipse covariance under unequal display
// scales. Low28/Low198 are already fixed on main by #229 (source CONTROLs);
// Low29's import side too — its export-side remainder is pinned by a Rust
// unit test in flow_export.rs.
import { readFileSync } from "node:fs";
import { estimateSpilloverFromControls } from "../../src/flow/compensation";
import { evaluatePredicate, importGatingMl } from "../../src/flow/gating";
import { readFlowPredicate } from "../../src/flow/sample";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";
import { buildFlowWorkspace } from "../../src/flow/workspace";
import { applyFlowJoMapping } from "../../src/lib/flowjo-table";
import { rowsToTable } from "../../src/lib/tabular-import";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const throws = (fn: () => unknown): boolean => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};
const approx = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

// ── Low38: compensation estimator overflow ──────────────────────────────
{
  const est = estimateSpilloverFromControls(["FL1"], [
    { fluorochrome: "FL1", columns: [[Number.MAX_VALUE, Number.MAX_VALUE]] },
  ]);
  check(
    "Low38 FIX MAX_VALUE control estimates unit diagonal",
    est.matrix.length === 1 && approx(est.matrix[0][0], 1),
    JSON.stringify(est.matrix),
  );
}
check(
  "Low38 FIX non-finite primary signal refused",
  throws(() =>
    estimateSpilloverFromControls(
      ["FL1"],
      [{ fluorochrome: "FL1", columns: [[Number.MAX_VALUE, Number.MAX_VALUE]] }],
      [[-Number.MAX_VALUE, -Number.MAX_VALUE]],
    ),
  ),
);
check(
  "Low38 FIX non-finite spillover coefficient refused",
  throws(() =>
    estimateSpilloverFromControls(
      ["FL1", "FL2"],
      [
        { fluorochrome: "FL1", columns: [[Number.MAX_VALUE, Number.MAX_VALUE], [Number.MAX_VALUE, Number.MAX_VALUE]] },
        { fluorochrome: "FL2", columns: [[0, 0], [100, 100]] },
      ],
      [[0, 0], [-Number.MAX_VALUE, -Number.MAX_VALUE]],
    ),
  ),
);
{
  // Ordinary recovery unchanged (CONTROL).
  const est = estimateSpilloverFromControls(
    ["FL1", "FL2"],
    [
      { fluorochrome: "FL1", columns: [[1010, 1010], [120, 120]] },
      { fluorochrome: "FL2", columns: [[30, 30], [1110, 1110]] },
    ],
    [[10, 10], [10, 10]],
  );
  check(
    "Low38 CONTROL ordinary estimate unchanged",
    approx(est.matrix[0][0], 1) && approx(est.matrix[0][1], 0.11) && approx(est.matrix[1][0], 20 / 1100) && approx(est.matrix[1][1], 1),
    JSON.stringify(est.matrix),
  );
}

// ── Low87: FlowJo empty-row notes ───────────────────────────────────────
{
  const wide = applyFlowJoMapping(
    [["Sample", "Count"], ["s1", "10"], ["", ""], ["", ""]],
    0,
    { layout: "wide", columns: ["sample", "data"] },
  );
  check(
    "Low87 FIX wide mapping notes empties removed by its filter",
    wide.notes.some((n) => n.includes("2 empty rows") && n.includes("skipped")),
    JSON.stringify(wide.notes),
  );
  check(
    "Low87 CONTROL wide mapped values unchanged",
    JSON.stringify(wide.rows) === JSON.stringify([["Sample", "Count"], ["s1", "10"]]),
    JSON.stringify(wide.rows),
  );
  const long = applyFlowJoMapping(
    [["Sample", "Population", "Statistic", "Value"], ["s1", "CD4", "Count", "10"], ["", "", "", ""], ["", "", "", ""]],
    0,
    { layout: "long", columns: ["sample", "population", "statistic", "value"] },
  );
  check(
    "Low87 FIX long mapping notes empties removed by its filter",
    long.notes.some((n) => n.includes("2 empty rows") && n.includes("skipped")),
    JSON.stringify(long.notes),
  );
  // CONTROL: an ordinary (non-FlowJo) import already notes the same rows.
  const ordinary = rowsToTable([["Sample", "Count"], ["s1", "10"], ["", ""], ["", ""]], "x.csv");
  check(
    "Low87 CONTROL ordinary import notes empty rows",
    ordinary.notes.some((n) => n.includes("2 empty rows")),
    JSON.stringify(ordinary.notes),
  );
}

// ── Low37: FCS-compensated mix returns the $SPILLOVER constraint ────────
const gHead =
  `<?xml version="1.0" encoding="UTF-8"?>\n<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">`;
const gTail = `</gating:Gating-ML>`;
{
  const doc =
    gHead +
    `<gating:RectangleGate gating:id="G1"><gating:dimension gating:compensation-ref="FCS" gating:min="10"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension></gating:RectangleGate>` +
    `<gating:RectangleGate gating:id="G2"><gating:dimension gating:compensation-ref="uncompensated" gating:min="5"><data-type:fcs-dimension data-type:name="FSC-A"/></gating:dimension></gating:RectangleGate>` +
    gTail;
  const r = importGatingMl(doc);
  const comp = r.compensation;
  check(
    "Low37 FIX fcs setup carries uncompensated scatter constraint",
    comp.kind === "fcs" && JSON.stringify(comp.uncompensatedParams ?? []) === JSON.stringify(["FSC-A"]),
    JSON.stringify(comp),
  );
  const docFluor =
    gHead +
    `<gating:RectangleGate gating:id="G1"><gating:dimension gating:compensation-ref="FCS" gating:min="10"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension></gating:RectangleGate>` +
    `<gating:RectangleGate gating:id="G2"><gating:dimension gating:compensation-ref="uncompensated" gating:min="5"><data-type:fcs-dimension data-type:name="FL2-H"/></gating:dimension></gating:RectangleGate>` +
    gTail;
  check("Low37 CONTROL uncompensated fluorescence alongside FCS still refused", throws(() => importGatingMl(docFluor)));
  const docOnly =
    gHead +
    `<gating:RectangleGate gating:id="G1"><gating:dimension gating:compensation-ref="FCS" gating:min="10"><data-type:fcs-dimension data-type:name="FL1-H"/></gating:dimension></gating:RectangleGate>` +
    gTail;
  const only = importGatingMl(docOnly).compensation;
  check(
    "Low37 CONTROL plain fcs setup shape unchanged",
    only.kind === "fcs" && !("uncompensatedParams" in only),
    JSON.stringify(only),
  );
}

// ── WSP fixtures (shared shape with sweep127/flow-gate-import) ──────────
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
const pop = (name: string, gate: string) => `<Population name="${name}"><Gate>${gate}</Gate></Population>`;
const ev = (pred: Parameters<typeof evaluatePredicate>[0], x: number, y: number) =>
  evaluatePredicate(pred, [Float32Array.from([x]), Float32Array.from([y])], ["CD4", "CD8"], 0);

// ── Low41: WSP rectangle exclusive upper bounds ─────────────────────────
{
  const rect2 =
    `<RectangleGate><dimension name="CD4" min="0" max="10"/><dimension name="CD8" min="0" max="10"/></RectangleGate>`;
  const r = parseFlowWorkspace(wsp(pop("R", rect2)));
  const pred = r.samples[0].sample.gating!.populations.find((p) => p.name === "R")!.predicate!;
  check("Low41 FIX wsp closed rect excludes exact upper edge", pred.kind === "rect" && !ev(pred, 10, 5) && !ev(pred, 5, 10) && !ev(pred, 10, 10), JSON.stringify(pred));
  check("Low41 FIX wsp closed rect keeps lower edge and interior", pred.kind === "rect" && ev(pred, 0, 5) && ev(pred, 5, 5) && ev(pred, 9.999, 9.999));
  check(
    "Low41 FIX wsp closed rect carries upperExclusive",
    pred.kind === "rect" && pred.upperExclusive === true,
    JSON.stringify(pred),
  );
  const persisted = readFlowPredicate(JSON.parse(JSON.stringify(pred)));
  check(
    "Low41 FIX upperExclusive survives predicate persistence",
    persisted?.kind === "rect" && persisted.upperExclusive === true,
    JSON.stringify(persisted),
  );
}
{
  const gate = `<RectangleGate><dimension name="CD4" min="0" max="10"/></RectangleGate>`;
  const r = parseFlowWorkspace(wsp(pop("R1", gate)));
  const pred = r.samples[0].sample.gating!.populations.find((p) => p.name === "R1")!.predicate!;
  check(
    "Low41 FIX wsp 1-D rectangle max stays exact (half-open range)",
    pred.kind === "range" && pred.max === 10,
    JSON.stringify(pred),
  );
}
{
  const rect2 = `<RectangleGate><dimension name="CD4" min="10"/><dimension name="CD8" min="0" max="20"/></RectangleGate>`;
  const r = parseFlowWorkspace(wsp(pop("OpenR", rect2)));
  const pops = r.samples[0].sample.gating!.populations;
  const main = pops.find((p) => p.name === "OpenR")!;
  const ids = main.predicate?.kind === "boolean" ? main.predicate.populationIds : [];
  const operands = ids.map((id) => pops.find((p) => p.id === id)!.predicate);
  check(
    "Low41 FIX wsp open-rect expansion ranges keep exact maxima",
    operands.length === 2 && operands.every((o) => o?.kind !== "range" || o.max === undefined || o.max === 20),
    JSON.stringify(operands),
  );
}
{
  // CONTROL: Gating-ML and application-drawn rects stay inclusive.
  const doc =
    gHead +
    `<gating:RectangleGate gating:id="C1"><gating:dimension gating:min="0" gating:max="10"><data-type:fcs-dimension data-type:name="CD4"/></gating:dimension>` +
    `<gating:dimension gating:min="0" gating:max="10"><data-type:fcs-dimension data-type:name="CD8"/></gating:dimension></gating:RectangleGate>` +
    gTail;
  const pred = importGatingMl(doc).populations.find((p) => p.id === "C1")!.predicate!;
  check("Low41 CONTROL Gating-ML rectangle stays inclusive", pred.kind === "rect" && ev(pred, 10, 5) === true, JSON.stringify(pred));
  const appRect = { kind: "rect", xParam: "CD4", yParam: "CD8", xMin: 0, xMax: 10, yMin: 0, yMax: 10 } as const;
  check("Low41 CONTROL application rectangle stays inclusive", ev(appRect, 10, 5) === true);
  // Writer round-trip: an inclusive rect keeps its boundary events
  // through .wsp export + reimport (maxima widen one ULP on write);
  // an exclusive rect round-trips at its exact max.
  const rtSample = (predicate: typeof appRect | { kind: "rect"; xParam: string; yParam: string; xMin: number; xMax: number; yMin: number; yMax: number; upperExclusive: boolean }) => ({
    sampleId: "s1",
    sourcePath: "/tmp/a.fcs",
    sourceKind: "fcs" as const,
    name: "S1",
    eventCount: 3,
    parameters: [{ name: "CD4" }, { name: "CD8" }],
    gating: {
      populations: [
        { id: "root", name: "All", parentId: null },
        { id: "r", name: "R", parentId: "root", predicate },
      ],
    },
  });
  for (const [label, predicate, atMax] of [
    ["inclusive", appRect, true],
    ["exclusive", { ...appRect, upperExclusive: true }, false],
  ] as const) {
    const xml = buildFlowWorkspace({ samples: [{ sample: rtSample(predicate) }] }).xml;
    const back = parseFlowWorkspace(xml).samples[0].sample.gating!.populations.find((p) => p.name === "R")!.predicate!;
    check(
      `Low41 FIX ${label} rect round-trips through .wsp writer`,
      back.kind === "rect" && ev(back, 10, 5) === atMax,
      JSON.stringify(back),
    );
  }
}

// ── Low42: ellipse covariance under unequal display scales ──────────────
{
  const ellipse =
    `<EllipsoidGate>` +
    `<dimension name="CD4"/><dimension name="CD8"/>` +
    `<mean><coordinate value="0"/><coordinate value="0"/></mean>` +
    `<covarianceMatrix>` +
    `<row><entry value="2.5"/><entry value="1.5"/></row>` +
    `<row><entry value="1.5"/><entry value="2.5"/></row>` +
    `</covarianceMatrix><distanceSquare value="1"/></EllipsoidGate>`;
  // CD8 displayed at half scale (linear T=2, A=0 → y/2); CD4 raw.
  const transforms =
    `<Transformations><linear maxRange="2" minRange="0"><parameter name="CD8"/></linear></Transformations>`;
  const r = parseFlowWorkspace(wsp(pop("E", ellipse), transforms));
  const pred = r.samples[0].sample.gating!.populations.find((p) => p.name === "E")!.predicate!;
  // Data point (.6,-.6) is inside (cov [[2.5,1.5],[1.5,2.5]], ds=1);
  // its display image (.6,-.3) must satisfy the imported predicate.
  check(
    "Low42 FIX affine-scaled ellipse accepts transformed interior point",
    pred.kind === "ellipse" && ev(pred, 0.6, -0.3) === true && ev(pred, 3, -0.3) === false,
    JSON.stringify(pred),
  );
  check(
    "Low42 FIX covariance scaled before radii/rotation",
    pred.kind === "ellipse" && approx(pred.rx, 1.6623, 1e-3) && approx(pred.ry, 0.6018, 1e-3) && approx(pred.rotation ?? 0, 19.33, 0.05),
    JSON.stringify(pred),
  );
  const plain = parseFlowWorkspace(wsp(pop("E", ellipse)));
  const ppred = plain.samples[0].sample.gating!.populations.find((p) => p.name === "E")!.predicate!;
  check(
    "Low42 CONTROL untransformed ellipse unchanged",
    ppred.kind === "ellipse" && approx(ppred.rx, 2) && approx(ppred.ry, 1) && approx(ppred.rotation ?? 0, 45),
    JSON.stringify(ppred),
  );
}

// ── Already fixed on main by #229 (source CONTROLs) ─────────────────────
{
  const flowRs = readFileSync(new URL("../../src-tauri/src/flow.rs", import.meta.url), "utf8");
  check(
    "Low28 ALREADY headerless-chain $TIMESTEP fallback present (#229)",
    flowRs.includes("parse_timestep(&pairs)") && flowRs.includes("chain_has_dataset"),
  );
  check(
    "Low198 ALREADY finite-only zeroing check present (#229)",
    flowRs.includes("!v.is_finite() || *out == 0.0"),
  );
  check(
    "Low29 ALREADY import-side Time scaling guard present (#229)",
    flowRs.includes("timestep_scaling_destroys"),
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All lane-C pins pass.");
