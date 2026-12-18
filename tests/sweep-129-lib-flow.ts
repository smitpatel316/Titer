// Sweep 129 lane LIB/FLOW pins (wired into `npm test` and the
// scoped-gate `sweep-129-lib-flow` leg; also runnable standalone:
// `node --import tsx tests/sweep-129-lib-flow.ts`).
//
// NEW behaviour (FAIL on base c122cf5d, PASS on head), report items:
//  MED2 Gating-ML BooleanGate duplicate refs (incl. repeated
//       complement) refuse instead of vanishing on reload.
//  MED3 compensation parameter cap (512) before n² allocation in both
//       readers; duplicate Gating-ML spillover row/coefficient refuse.
//  MED4 non-finite ellipse/polygon/quadrant coordinates refuse (Gating-ML)
//       or drop with a warning (WSP) instead of dropping on reload.
//  L5   pzfx per-element attribute cap. L6 flow XML depth caps.
//  L7   thumbnail cache never resolves a revoked URL (evict/dispose
//       mid-load rejects; stale-refs pending is the store-ui lane's).
//  L8   drawing transfer / guides caps. L9 frozen-result stat rows
//       validated. L10 empty-quoted-field concatenation (tabular
//       whitespace delimiter; the prism-csv hard-against form is
//       unreachable and `"""b"""` is a valid escaped-quote field —
//       pinned as regression below). L11 workflow library preserves
//       invalid entries + quota-safe. L12 materializeConverted keeps
//       trailing rows. L13 graphSourceCandidates orphan match.
//  L14  rotation 359.9999 → 0. L15 SVG clip-id uniquified per export.
// (MED1 workflow guards are the store-ui lane's fix — not here.)
//
// REGRESSION pins (PASS on base and head, labelled inline).

import assert from "node:assert/strict";
import { importGatingMl, validateGatingTree } from "../src/flow/gating";
import { parseFlowWorkspace } from "../src/flow/wsp-reader";
import { parsePzfx } from "../src/lib/pzfx";
import { createThumbnailCache, graphSourceCandidates } from "../src/lib/navigator-zoom";
import {
  DRAWING_TRANSFER_MARKER,
  normalizeGuides,
  normalizeRotationDeg,
  parseDrawingTransfer,
  storedRotation,
} from "../src/lib/layout-objects";
import { drawingObjectsSvg } from "../src/lib/drawing-object-export";
import { parseProjectFile } from "../src/lib/project-file";
import { parseCsv } from "../src/lib/prism-csv";
import { parseDelimited } from "../src/lib/tabular-import";
import {
  WORKFLOW_LIBRARY_KEY,
  listSavedWorkflows,
  removeSavedWorkflow,
  saveSavedWorkflow,
  type WorkflowLibraryStorage,
} from "../src/lib/workflow-library";
import { materializeConverted } from "../src/lib/materialize-result";
import type { Workflow } from "../src/workflows/types";

let passed = 0;
const ok = (name: string) => {
  passed++;
  console.log(`ok ${passed} - ${name}`);
};
function throwsWith(fn: () => unknown, re: RegExp, label: string): void {
  assert.throws(fn, re, label);
}

// ── Gating-ML helpers ────────────────────────────────────────────────
const HEAD =
  `<?xml version="1.0" encoding="UTF-8"?>\n<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes">`;
const TAIL = `</gating:Gating-ML>`;
const dim = (name: string, attrs = "") =>
  `<gating:dimension gating:compensation-ref="uncompensated" ${attrs}><data-type:fcs-dimension data-type:name="${name}"/></gating:dimension>`;
const rectA = `<gating:RectangleGate gating:id="a">${dim("CD4", 'gating:min="1"')}</gating:RectangleGate>`;

// ── MED2: duplicate boolean references ───────────────────────────────
throwsWith(
  () =>
    importGatingMl(
      HEAD + rectA +
        `<gating:BooleanGate gating:id="b"><gating:and>` +
        `<gating:gateReference gating:ref="a"/><gating:gateReference gating:ref="a"/>` +
        `</gating:and></gating:BooleanGate>` + TAIL,
    ),
  /repeats a gate reference/,
  "duplicate ref",
);
ok("MED2 BooleanGate and over [a, a] refuses");

throwsWith(
  () =>
    importGatingMl(
      HEAD + rectA +
        `<gating:BooleanGate gating:id="b"><gating:or>` +
        `<gating:gateReference gating:ref="a" gating:use-as-complement="true"/>` +
        `<gating:gateReference gating:ref="a" gating:use-as-complement="true"/>` +
        `</gating:or></gating:BooleanGate>` + TAIL,
    ),
  /repeats a gate reference/,
  "duplicate complement",
);
ok("MED2 BooleanGate with the same complement twice refuses");

throwsWith(
  () =>
    validateGatingTree([
      { id: "a", name: "A", parentId: null },
      { id: "b", name: "B", parentId: null, predicate: { kind: "boolean", op: "and", populationIds: ["a", "a"] } },
    ]),
  /repeats a boolean operand/,
  "validate duplicate",
);
ok("MED2 validateGatingTree refuses duplicate operands");

// REGRESSION: a distinct-operand boolean still imports.
{
  const r = importGatingMl(
    HEAD + rectA +
      `<gating:RectangleGate gating:id="c">${dim("CD8", 'gating:min="2"')}</gating:RectangleGate>` +
      `<gating:BooleanGate gating:id="b"><gating:and>` +
      `<gating:gateReference gating:ref="a"/><gating:gateReference gating:ref="c"/>` +
      `</gating:and></gating:BooleanGate>` + TAIL,
  );
  assert.equal(r.populations.find((p) => p.id === "b")?.predicate?.kind, "boolean");
  ok("REGRESSION distinct-operand BooleanGate imports");
}

// ── MED3: compensation caps + duplicates (Gating-ML) ─────────────────
{
  const params = Array.from({ length: 600 }, (_, i) => `<data-type:parameter data-type:name="p${i}"/>`).join("");
  throwsWith(
    () =>
      importGatingMl(
        HEAD +
          `<transforms:spilloverMatrix transforms:id="m"><data-type:parameters>${params}</data-type:parameters></transforms:spilloverMatrix>` +
          TAIL,
      ),
    /512-parameter limit/,
    "gating matrix cap",
  );
  ok("MED3 600-parameter Gating-ML spilloverMatrix refused before allocation");
}
{
  const matrix = (rows: string) =>
    HEAD +
    `<transforms:spilloverMatrix transforms:id="m"><data-type:parameters>` +
    `<data-type:parameter data-type:name="CD4"/><data-type:parameter data-type:name="CD8"/>` +
    `</data-type:parameters>${rows}</transforms:spilloverMatrix>` + TAIL;
  const coeff = (col: string, v: string) =>
    `<transforms:coefficient data-type:parameter="${col}" transforms:value="${v}"/>`;
  throwsWith(
    () =>
      importGatingMl(
        matrix(
          `<transforms:spillover data-type:parameter="CD4">${coeff("CD4", "1")}${coeff("CD4", "0.5")}</transforms:spillover>`,
        ),
      ),
    /repeats the coefficient/,
    "duplicate coefficient",
  );
  ok("MED3 duplicate spillover coefficient refuses");
  throwsWith(
    () =>
      importGatingMl(
        matrix(
          `<transforms:spillover data-type:parameter="CD4">${coeff("CD4", "1")}${coeff("CD8", "0")}</transforms:spillover>` +
            `<transforms:spillover data-type:parameter="CD4">${coeff("CD4", "1")}${coeff("CD8", "0")}</transforms:spillover>`,
        ),
      ),
    /repeats the spillover row/,
    "duplicate row",
  );
  ok("MED3 duplicate spillover row refuses");
}

// ── MED4: ellipse scale extremes (Gating-ML) ─────────────────────────
// Sweep 134 scale-normalised the eigen-decomposition: cxx=cyy=1e308
// now imports with finite radius sqrt(1e308)=1e154 (the old refusal
// was trace overflow, not a non-finite ellipse). A genuinely
// non-finite radius still refuses in gating.ts.
{
  const imported = importGatingMl(
    HEAD +
      `<gating:EllipsoidGate gating:id="e">${dim("CD4")}${dim("CD8")}` +
      `<gating:mean><gating:coordinate data-type:value="0"/><gating:coordinate data-type:value="0"/></gating:mean>` +
      `<gating:covarianceMatrix>` +
      `<gating:row><gating:entry data-type:value="1e308"/><gating:entry data-type:value="0"/></gating:row>` +
      `<gating:row><gating:entry data-type:value="0"/><gating:entry data-type:value="1e308"/></gating:row>` +
      `</gating:covarianceMatrix><gating:distanceSquare data-type:value="1"/></gating:EllipsoidGate>` +
      TAIL,
  );
  const pop = imported.populations.find((x) => x.id === "e");
  assert.ok(pop && pop.predicate?.kind === "ellipse", "ellipse population imported");
  if (pop.predicate?.kind === "ellipse") {
    assert.strictEqual(pop.predicate.rx, 1e154);
    assert.strictEqual(pop.predicate.ry, 1e154);
  }
}
ok("MED4 EllipsoidGate cxx=cyy=1e308 imports finite radius 1e154 (sweep 134)");

// ── WSP helpers ──────────────────────────────────────────────────────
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
const wspPops = (xml: string) => parseFlowWorkspace(xml).samples[0].sample.gating!.populations;

// ── MED3: compensation cap (WSP) ─────────────────────────────────────
{
  const params = Array.from({ length: 600 }, (_, i) => `<parameter name="p${i}"/>`).join("");
  const r = parseFlowWorkspace(wsp("", `<spilloverMatrix><parameters>${params}</parameters></spilloverMatrix>`));
  assert.equal(r.samples[0].sample.compensation, undefined);
  assert.ok(r.warnings.some((w) => w.includes("512-parameter limit")), r.warnings.join("; "));
  ok("MED3 600-parameter WSP spillover matrix skipped with named warning");
}

// ── MED4: non-finite gates (WSP) ─────────────────────────────────────
{
  const gate =
    `<EllipsoidGate><dimension name="CD4"/><dimension name="CD8"/>` +
    `<mean><coordinate value="0"/><coordinate value="0"/></mean>` +
    `<covarianceMatrix><row><entry value="1e308"/><entry value="0"/></row>` +
    `<row><entry value="0"/><entry value="1e308"/></row></covarianceMatrix>` +
    `<distanceSquare value="1"/></EllipsoidGate>`;
  const r = parseFlowWorkspace(wsp(pop("E", gate)));
  const p = wspPops(wsp(pop("E", gate))).find((x) => x.name === "E")!;
  // Sweep 134 scale-normalised eigen: finite radius 1e154, no drop.
  assert.ok(p.predicate?.kind === "ellipse", "ellipse predicate imported");
  if (p.predicate?.kind === "ellipse") {
    assert.strictEqual(p.predicate.rx, 1e154);
    assert.strictEqual(p.predicate.ry, 1e154);
  }
  assert.ok(!r.warnings.some((w) => w.includes("non-finite")), r.warnings.join("; "));
  ok("MED4 EllipsoidGate cxx=cyy=1e308 imports finite radius 1e154 in WSP (sweep 134)");
}
{
  // A linear transform with a tiny range sends a finite 1e308 vertex /
  // divider to Infinity in display space.
  const transforms =
    `<Transformations><linear maxRange="1e-308" minRange="0"><parameter name="CD4"/></linear></Transformations>`;
  const poly =
    `<PolygonGate><dimension name="CD4"/><dimension name="CD8"/>` +
    `<vertex><coordinate value="1e308"/><coordinate value="1"/></vertex>` +
    `<vertex><coordinate value="2"/><coordinate value="3"/></vertex>` +
    `<vertex><coordinate value="4"/><coordinate value="5"/></vertex></PolygonGate>`;
  const r = parseFlowWorkspace(wsp(pop("P", poly), transforms));
  assert.equal(r.samples[0].sample.gating!.populations.find((x) => x.name === "P")!.predicate, undefined);
  assert.ok(r.warnings.some((w) => w.includes("non-finite vertex")), r.warnings.join("; "));
  ok("MED4 WSP polygon vertex transforming non-finite dropped with warning");

  const quad2 =
    `<QuadrantGate><divider id="d1"><fcs-dimension name="CD4"/><value>1e308</value></divider>` +
    `<divider id="d2"><fcs-dimension name="CD8"/><value>5</value></divider>` +
    `<Quadrant><position divider_ref="d1" location="1.5e308"/><position divider_ref="d2" location="10"/></Quadrant></QuadrantGate>`;
  const r2 = parseFlowWorkspace(wsp(pop("Q", quad2), transforms));
  assert.equal(r2.samples[0].sample.gating!.populations.find((x) => x.name === "Q")!.predicate, undefined);
  assert.ok(r2.warnings.some((w) => w.includes("non-finite divider")), r2.warnings.join("; "));
  ok("MED4 WSP quadrant threshold transforming non-finite dropped with warning");
}

// ── L5: pzfx attribute flood ─────────────────────────────────────────
{
  const attrs = Array.from({ length: 10_000 }, (_, i) => `a${i}="v"`).join(" ");
  const r = parsePzfx(`<GraphPadPrismFile><Table ${attrs}/></GraphPadPrismFile>`);
  assert.ok(
    r.issues.some((i) => i.severity === "error" && /attributes/.test(i.message)),
    JSON.stringify(r.issues),
  );
  ok("L5 pzfx element with 10k attributes refused");
  // REGRESSION: an ordinary one-table file still reads without an
  // error issue. (An empty root is NOT clean — it errors "No tables
  // in this file could be imported" on base c122cf5d too, pre-existing
  // pzfx.ts behaviour the L5 cap does not touch; corrected fixture.)
  const clean = parsePzfx(
    `<GraphPadPrismFile PrismXMLVersion="5.00">` +
      `<Table ID="Table0" XFormat="none" TableType="OneWay"><Title>T</Title>` +
      `<YColumn Subcolumns="1"><Title>Y</Title><Subcolumn><d>1</d><d>2</d></Subcolumn></YColumn></Table></GraphPadPrismFile>`,
  );
  assert.ok(!clean.issues.some((i) => i.severity === "error"), JSON.stringify(clean.issues));
  ok("REGRESSION ordinary one-table pzfx reads without error");
}

// ── L6: flow XML depth ───────────────────────────────────────────────
{
  const deep = `<Workspace>${"<w>".repeat(1000)}${"</w>".repeat(1000)}</Workspace>`;
  let err: unknown;
  try {
    parseFlowWorkspace(deep);
  } catch (e) {
    err = e;
  }
  assert.ok(err instanceof Error && !(err instanceof RangeError), String(err));
  assert.match((err as Error).message, /nested deeper than 200/);
  ok("L6 1000-deep WSP wrapper refused with named error, not RangeError");

  throwsWith(
    () => importGatingMl(HEAD + "<w>".repeat(1000) + "</w>".repeat(1000) + TAIL),
    /nested deeper than 200/,
    "gating depth",
  );
  ok("L6 1000-deep Gating-ML wrapper refused with named error");

  const chain = Array.from({ length: 1002 }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    parentId: i === 0 ? null : `p${i - 1}`,
  })).reverse();
  throwsWith(() => validateGatingTree(chain), /nested deeper than 1000/, "validate depth");
  ok("L6 validateGatingTree refuses a >1000-deep parent chain by name");
}

// ── L7: thumbnail cache revoked URL ──────────────────────────────────
{
  const revoked: string[] = [];
  let resolveLoad: (url: string) => void = () => {};
  const cache = createThumbnailCache(
    () => new Promise<string>((resolve) => (resolveLoad = resolve)),
    (url) => revoked.push(url),
  );
  const pending = cache.get("g1", [{}]);
  cache.evict("g1");
  resolveLoad("blob:dead");
  await assert.rejects(pending, /evicted while loading/);
  assert.deepEqual(revoked, ["blob:dead"]);
  ok("L7 evict-mid-load rejects instead of resolving the revoked URL");

  let resolve2: (url: string) => void = () => {};
  const cache2 = createThumbnailCache(
    () => new Promise<string>((resolve) => (resolve2 = resolve)),
    (url) => revoked.push(url),
  );
  const pending2 = cache2.get("g2", [{}]);
  cache2.dispose();
  resolve2("blob:dead2");
  await assert.rejects(pending2, /evicted while loading/);
  assert.ok(revoked.includes("blob:dead2"));
  ok("L7 dispose-mid-load rejects instead of resolving the revoked URL");

  // REGRESSION: a load that lands unevicted still resolves + caches.
  const cache3 = createThumbnailCache(async () => "blob:live", () => {});
  assert.equal(await cache3.get("g3", [{}]), "blob:live");
  ok("REGRESSION unevicted thumbnail load resolves");
}

// ── L8: drawing transfer / guides caps ───────────────────────────────
{
  let n = 0;
  const freshId = () => `id${++n}`;
  const many = Array.from({ length: 300 }, () => ({ kind: "rect", x: 0, y: 0, width: 10, height: 10 }));
  const parsed = parseDrawingTransfer(
    JSON.stringify({ marker: DRAWING_TRANSFER_MARKER, version: 1, objects: many }),
    freshId,
  )!;
  assert.equal(parsed.length, 200);
  ok("L8 drawing transfer capped at MAX_DRAWINGS (200)");

  const [obj] = parseDrawingTransfer(
    JSON.stringify({
      marker: DRAWING_TRANSFER_MARKER,
      version: 1,
      objects: [
        {
          kind: "rect",
          x: 1e308,
          y: 0,
          width: 1e308,
          height: 10,
          text: "t".repeat(20_000),
          color: "c".repeat(100),
          strokeWidth: 1e308,
          crop: { left: 0.1, top: 0.1, width: 0.5, height: 0.5 },
        },
      ],
    }),
    freshId,
  )!;
  assert.ok(obj.x <= 100_000 && obj.width <= 100_000, `geometry clamped: ${obj.x}/${obj.width}`);
  assert.equal(obj.text!.length, 10_000);
  assert.equal(obj.color, undefined);
  assert.equal(obj.strokeWidth, 100);
  assert.equal(obj.crop, undefined, "crop on a non-picture dropped");
  ok("L8 oversized transfer geometry/text/color/stroke clamped, non-picture crop dropped");

  const guides = normalizeGuides({ x: Array.from({ length: 5000 }, (_, i) => i), y: [1] })!;
  assert.equal(guides.x.length, 1000);
  ok("L8 guides capped per axis");
}

// ── L9: frozen figure stat rows ──────────────────────────────────────
{
  // A readable table must ride along: a figure-only file is rejected
  // ("no readable data tables") before frozen-result validation runs.
  const figure = (frozenResultsByAnalysis: unknown) => ({
    app: "titer",
    project: {
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "T",
          parentId: null,
          tableType: "xy",
          data: { columns: ["Title", "X", "Y"], rows: [[null, "1", "2"]] },
        },
        fig1: {
          id: "fig1",
          type: "figure",
          name: "Figure 1",
          parentId: null,
          panels: [],
          grid: { rows: 1, cols: 1 },
          frozenResultsByAnalysis,
        },
      },
      rootOrder: ["t1", "fig1"],
      childOrder: {},
    },
  });
  const bad = parseProjectFile(
    figure({ a1: { testType: "t-test", stats: [null], groups: [], notes: "" } }),
  );
  assert.ok(!("error" in bad));
  if (!("error" in bad)) {
    assert.equal(bad.project.nodes["fig1"].frozenResultsByAnalysis, undefined);
    assert.ok(
      bad.issues.some((i) => i.severity === "warning" && /frozen results/.test(i.message)),
      JSON.stringify(bad.issues),
    );
  }
  ok("L9 frozenResultsByAnalysis with a null stat row dropped with warning");

  // REGRESSION: a well-formed frozen snapshot survives.
  const good = parseProjectFile(
    figure({ a1: { testType: "t-test", stats: [{ label: "P value", value: 0.03 }], groups: [], notes: "n" } }),
  );
  assert.ok(!("error" in good));
  if (!("error" in good)) {
    assert.equal(
      good.project.nodes["fig1"].frozenResultsByAnalysis?.["a1"]?.stats[0]?.label,
      "P value",
    );
  }
  ok("REGRESSION well-formed frozen snapshot survives");
}

// ── L10: empty-quoted-field concatenation ────────────────────────────
// Round 12 Low210 refinement: the whitespace separator now ends the
// quoted field (`"" 1 2` in a .dat is valid), so `"" "b"` reads as the
// two fields it is — `""` and `b` — instead of refusing. The L10 harm
// (silently merging into the single field `b`) stays pinned: the
// result must be two fields, never one merged `b`.
assert.deepEqual(parseDelimited('"" "b"', " "), [["", "b"]], "tabular whitespace merge");
ok('L10 tabular `"" "b"` (whitespace delimiter) reads as two fields instead of merging to b');
// REGRESSION: `"""b"""` is a valid escaped-quote field, and ordinary
// quoted fields still parse in both readers.
assert.deepEqual(parseCsv('"""b"""'), [['"b"']]);
assert.deepEqual(parseCsv('"a",b'), [["a", "b"]]);
assert.deepEqual(parseDelimited('"a",b', ","), [["a", "b"]]);
ok("REGRESSION valid quoted fields parse in both CSV readers");

// ── L11: workflow library preservation + quota ───────────────────────
{
  const workflow: Workflow = {
    id: "wf-clean",
    name: "Clean import",
    triggers: { onImport: { tableType: "column", minColumns: 2 } },
    steps: [
      { kind: "import", id: "imp", tableType: "column" },
      {
        kind: "clean",
        id: "clean",
        table: { source: "import-step", stepId: "imp" },
        ops: [{ op: "drop-empty-rows" }],
      },
    ],
  } as Workflow;
  const mem = (): WorkflowLibraryStorage & { map: Map<string, string> } => {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  };
  const storage = mem();
  const invalidEntry = { id: "hand-edited", name: "Old schema", steps: "nope" };
  storage.setItem(WORKFLOW_LIBRARY_KEY, JSON.stringify([invalidEntry]));
  assert.equal(saveSavedWorkflow(workflow, storage).ok, true);
  const raw = JSON.parse(storage.map.get(WORKFLOW_LIBRARY_KEY)!) as unknown[];
  assert.ok(raw.some((e) => JSON.stringify(e) === JSON.stringify(invalidEntry)), "invalid entry preserved");
  assert.deepEqual(listSavedWorkflows(storage).map((w) => w.id), ["wf-clean"]);
  ok("L11 invalid library entry survives a save of another workflow");

  assert.equal(removeSavedWorkflow("wf-clean", storage), true);
  const raw2 = JSON.parse(storage.map.get(WORKFLOW_LIBRARY_KEY)!) as unknown[];
  assert.deepEqual(raw2, [invalidEntry]);
  ok("L11 invalid library entry survives a remove of another workflow");

  const quota: WorkflowLibraryStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  };
  const refused = saveSavedWorkflow(workflow, quota);
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.match(refused.issues[0].message, /couldn't be saved/);
  assert.equal(removeSavedWorkflow("wf-clean", quota), false);
  ok("L11 storage quota throw stays inside the {ok}/boolean contract");

  const corrupt = mem();
  corrupt.setItem(WORKFLOW_LIBRARY_KEY, "{not json");
  assert.equal(saveSavedWorkflow(workflow, corrupt).ok, false);
  assert.equal(corrupt.map.get(WORKFLOW_LIBRARY_KEY), "{not json", "corrupt store not overwritten");
  ok("L11 corrupt store refuses save instead of being overwritten");
}

// ── L12: materializeConverted trailing rows ──────────────────────────
{
  const m = materializeConverted({
    column: "Dose",
    fromUnit: "mM",
    toUnit: "µM",
    values: [{ row: 2, original: 1, converted: 1000 }],
    sourceRows: 5,
  });
  assert.equal(m.table.rows.length, 5);
  assert.deepEqual(m.table.rows[4], [null, null]);
  ok("L12 converted column with trailing blanks keeps full source length");
}

// ── L13: graphSourceCandidates orphan ────────────────────────────────
{
  const nodes = {
    t1: { id: "t1", type: "table", name: "T", parentId: null },
    orphan: { id: "orphan", type: "graph", name: "G", parentId: "missing" },
    t2: { id: "t2", type: "table", name: "T2", parentId: null, tableType: "column" },
    t3: { id: "t3", type: "table", name: "T3", parentId: null, tableType: "column" },
    g2: { id: "g2", type: "graph", name: "G2", parentId: "t2" },
  } as never;
  assert.deepEqual(graphSourceCandidates(nodes, "t1"), []);
  // REGRESSION: a same-type graph on a real table is still offered.
  assert.deepEqual(
    graphSourceCandidates(nodes, "t3").map((n) => n.id),
    ["g2"],
  );
  ok("L13 orphan graph is not a source candidate; real same-type graph is");
}

// ── L14: rotation rounding ───────────────────────────────────────────
assert.equal(normalizeRotationDeg(359.9999), 0);
assert.equal(storedRotation(359.9999), undefined);
assert.equal(normalizeRotationDeg(359.999), 359.999);
ok("L14 normalizeRotationDeg(359.9999) === 0");

// ── L15: SVG clip-id collision ───────────────────────────────────────
{
  const pic = (id: string, x: number) => ({
    id,
    kind: "picture" as const,
    x,
    y: 0,
    width: 10,
    height: 10,
    src: "data:image/png;base64,x",
    crop: { left: 0.1, top: 0, width: 0.5, height: 1 },
  });
  const svg = drawingObjectsSvg([pic("a/b", 0), pic("a-b", 20)], {
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    fontFamily: "sans",
    grayscale: false,
  });
  const clipIds = [...svg.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(clipIds.length, 2);
  assert.notEqual(clipIds[0], clipIds[1]);
  for (const id of clipIds) assert.ok(svg.includes(`url(#${id})`), `clip ref ${id}`);
  ok("L15 colliding picture ids get distinct SVG clips");
}

console.log(`\nsweep-129-lib-flow: ${passed} pins passed`);
