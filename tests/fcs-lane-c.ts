// FCS Lane C pins (Dec 18 2026): entry routing incl. flow-off, .wsp
// workspace import reachability, compensation fixture correctness,
// FCS export byte validity, and save/reopen of gates/populations/graphs.
// Run: node --import tsx tests/fcs-lane-c.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyOpenPaths, isFcsFile, isWspFile } from "../src/store/document-helpers";
import { compensateColumns, parseSpilloverKeyword } from "../src/flow/compensation";
import { setFlowEnabled } from "../src/flow/feature-flag";
import { resolveWspSamplePath } from "../src/flow/wsp-reader";
import { executeImportFlowWorkspace, executeReloadFlowSample } from "../src/store/mcp-flow";
import { parseProjectText, serializeProjectFile } from "../src/lib/project-file";

let n = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); n++; };
const eq = (a: unknown, b: unknown, msg: string) => { assert.deepEqual(a, b, msg); n++; };

// ── Entry classifier: .wsp is a flow file, never a project/unknown ──
ok(isWspFile("/data/workspace.wsp"), "lowercase .wsp");
ok(isWspFile("/data/WORKSPACE.WSP"), "uppercase .WSP");
ok(!isWspFile("/data/sample.fcs"), "fcs is not wsp");
ok(!isWspFile("/data/workspace.wsp.bak"), "trailing ext wins");
ok(isFcsFile("/data/sample.fcs"), "fcs classifier unchanged");
const classes = classifyOpenPaths(["/a/one.fcs", "/a/ws.wsp", "/a/WS2.WSP", "/a/proj.hlx", "/a/x.xyz"]);
eq(classes.fcs, ["/a/one.fcs"], "fcs bucket");
eq(classes.wsp, ["/a/ws.wsp", "/a/WS2.WSP"], "wsp bucket");
eq(classes.unknown, ["/a/x.xyz"], "wsp never lands in unknown");

// ── .wsp sample paths resolve against the workspace folder ──
eq(resolveWspSamplePath("/data/run/ws.wsp", "sample.fcs"), "/data/run/sample.fcs", "relative uri joins wsp dir");
eq(resolveWspSamplePath("/data/run/ws.wsp", "sub/sample.fcs"), "/data/run/sub/sample.fcs", "relative subpath");
eq(resolveWspSamplePath("/data/run/ws.wsp", "/elsewhere/sample.fcs"), "/elsewhere/sample.fcs", "absolute uri kept");
eq(resolveWspSamplePath("C:\\data\\ws.wsp", "sample.fcs"), "C:\\data\\sample.fcs", "windows wsp dir");
eq(resolveWspSamplePath("C:\\data\\ws.wsp", "D:\\other\\sample.fcs"), "D:\\other\\sample.fcs", "windows absolute kept");
eq(resolveWspSamplePath("/data/run/ws.wsp", ""), "", "empty uri stays empty");

// ── Compensation: synth-spill + f1c spellings all compensate identically ──
// Extract each fixture's spillover keyword from its own TEXT segment,
// parse it, and check the compensated oracle (raw x S^-1, row vector).
function keywordOf(path: string, key: string): string {
  const buf = readFileSync(path);
  const textStart = parseInt(buf.subarray(10, 18).toString("ascii").trim(), 10);
  const textEnd = parseInt(buf.subarray(18, 26).toString("ascii").trim(), 10);
  const delim = String.fromCharCode(buf[textStart]);
  const parts = buf.subarray(textStart, textEnd + 1).toString("ascii").split(delim);
  for (let i = 1; i + 1 < parts.length; i += 2) if (parts[i] === key) return parts[i + 1];
  throw new Error(`${key} not in ${path}`);
}
const rawCols = [
  Float32Array.from([100, 200, 300, 400]),
  Float32Array.from([200, 400, 600, 800]),
  Float32Array.from([300, 600, 900, 1200]),
];
for (const [file, key] of [
  ["tests/testdata/fcs/synth-spill.fcs", "$SPILLOVER"],
  ["tests/testdata/fcs/f1c-bare-spill.fcs", "SPILL"],
  ["tests/testdata/fcs/f1c-comp.fcs", "$COMP"],
] as const) {
  const parsed = parseSpilloverKeyword(keywordOf(file, key));
  eq(parsed.fluorochromes, ["FL1-A", "FL2-A", "FL3-A"], `${file} fluorochromes`);
  const comp = compensateColumns(rawCols, parsed.fluorochromes, parsed.fluorochromes, parsed.matrix);
  ok(Math.abs(comp[0][0] - 96.33116) < 1e-3, `${file} compensated FL1-A[0] oracle, got ${comp[0][0]}`);
  ok(Math.abs(comp[1][0] - 183.44211) < 1e-3, `${file} compensated FL2-A[0] oracle, got ${comp[1][0]}`);
  ok(Math.abs(comp[2][3] - 1174.1337) < 1e-3, `${file} compensated FL3-A[3] oracle, got ${comp[2][3]}`);
}

// ── Export byte validity: the golden export parses as FCS 3.1 with
// agreeing HEADER/TEXT offsets, $TOT, and exact gated values ──
{
  const buf = readFileSync("tests/testdata/flow/export-golden.fcs");
  eq(buf.subarray(0, 6).toString("ascii"), "FCS3.1", "export version");
  const field = (lo: number, hi: number) => parseInt(buf.subarray(lo, hi).toString("ascii").trim(), 10);
  const [textStart, textEnd, dataStart, dataEnd] = [field(10, 18), field(18, 26), field(26, 34), field(34, 42)];
  eq(textStart, 58, "TEXT starts after the 58-byte HEADER");
  eq(dataStart, textEnd + 1, "DATA follows TEXT with no gap");
  eq(dataEnd - dataStart + 1, 2 * 3 * 4, "DATA holds 2 gated events x 3 params x f32");
  eq(buf.length, dataEnd + 1, "no trailing bytes past DATA");
  const text = buf.subarray(textStart, textEnd + 1).toString("ascii");
  ok(text.includes("$TOT/2/"), "$TOT is the gated count");
  ok(text.includes(`$BEGINDATA/${dataStart}/`), "TEXT $BEGINDATA agrees with HEADER");
  ok(text.includes(`$ENDDATA/${dataEnd}/`), "TEXT $ENDDATA agrees with HEADER");
  ok(text.includes("$BYTEORD/1,2,3,4/"), "little-endian declared");
  const words: number[] = [];
  for (let i = dataStart; i + 4 <= buf.length; i += 4) words.push(buf.readFloatLE(i));
  eq(words, [100, 10, 0.5, 300, 30, 2.5], "gated events 0 and 2, exact values");
}

// ── .wsp import executor: flow-off refuses; flow-on imports each
// sample's FCS and overlays gating/compensation/transforms ──
const wspXml = `<?xml version="1.0" encoding="UTF-8"?>
<Workspace version="20.0" flowJoVersion="10.8">
<SampleList><Sample>
<DataSet uri="file:sample.fcs"/>
<Keywords>
<Keyword name="$PAR" value="2"/><Keyword name="$TOT" value="4"/>
<Keyword name="$P1N" value="CD4"/><Keyword name="$P1R" value="262144"/>
<Keyword name="$P2N" value="CD8"/><Keyword name="$P2R" value="262144"/>
</Keywords>
<SampleNode name="Sample A" count="4"><Subpopulations>
<Population name="CD4+" count="2"><Gate><RectangleGate eventsInside="1">
<dimension><parameter name="CD4"/><min>100</min><max>1000</max></dimension>
</RectangleGate></Gate></Population>
</Subpopulations></SampleNode>
</Sample></SampleList></Workspace>`;

function fakeSummary(path: string, sampleId: string, name?: string) {
  return {
    sampleId, name: name ?? "Sample A", sourcePath: path, version: "FCS3.1", dataset: 0,
    eventCount: 4,
    parameters: [{ name: "CD4", bits: 32, range: 262144 }, { name: "CD8", bits: 32, range: 262144 }],
    datasets: [{ index: 0, parameters: 2, events: 4 }],
    spillover: null, instrument: null, timeStep: null, normalisations: [], warnings: [],
    store: { sampleId, name: name ?? "Sample A", eventCount: 4, parameterCount: 2, bytes: 32 },
  };
}

async function wspLegs() {
  const created: { ref: unknown }[] = [];
  const nodes: Record<string, unknown> = {};
  let revision = 0;
  const deps = {
    getState: () => ({ nodes, rootOrder: [], childOrder: {}, activeNodeId: null, revision, projectName: "lane-c" }) as never,
    createFlowSample: (ref: never) => {
      created.push({ ref });
      const r = ref as { sampleId: string; name: string };
      nodes[r.sampleId] = { id: r.sampleId, type: "sample", name: r.name, parentId: null, flowSample: ref };
      revision++;
      return r.sampleId;
    },
    readTextFile: async () => wspXml,
    importFcs: async (path: string, sampleId?: string, name?: string) => fakeSummary(path, sampleId!, name) as never,
    flush: async () => {},
  };
  setFlowEnabled(false);
  await assert.rejects(
    executeImportFlowWorkspace(deps as never, { path: "/data/run/ws.wsp" }, "project-1"),
    /FlowJo module is off/,
    "wsp import refuses while the module is off",
  );
  n++;
  eq(created.length, 0, "flow-off wsp import creates nothing");

  setFlowEnabled(true);
  const out = await executeImportFlowWorkspace(deps as never, { path: "/data/run/ws.wsp" }, "project-1");
  const result = out.result as { samples: { name: string; event_count: number; populations: number; loaded: boolean }[]; warnings: string[] };
  eq(result.samples.length, 1, "one workspace sample imported");
  eq(result.samples[0].loaded, true, "sample FCS loaded");
  eq(result.samples[0].event_count, 4, "event count from the FCS import");
  ok(result.samples[0].populations >= 2, "root + CD4+ populations carried");
  const ref = created[0].ref as { sourcePath: string; gating?: { populations: { name: string; predicate?: unknown }[] } };
  eq(ref.sourcePath, "/data/run/sample.fcs", "relative DataSet uri resolved against the wsp folder");
  ok(ref.gating?.populations.some((p) => p.name === "CD4+" && p.predicate), "CD4+ gate predicate overlaid on the imported sample");

  // Missing FCS: the workspace structure still lands, loudly warned.
  const created2: unknown[] = [];
  const nodes2: Record<string, unknown> = {};
  let revision2 = 0;
  const deps2 = {
    ...deps,
    getState: () => ({ nodes: nodes2, rootOrder: [], childOrder: {}, activeNodeId: null, revision: revision2, projectName: "lane-c" }) as never,
    createFlowSample: (ref: never) => {
      created2.push(ref);
      const r = ref as { sampleId: string; name: string };
      nodes2[r.sampleId] = { id: r.sampleId, type: "sample", name: r.name, parentId: null, flowSample: ref };
      revision2++;
      return r.sampleId;
    },
    importFcs: async () => { throw new Error("file not found"); },
  };
  const out2 = await executeImportFlowWorkspace(deps2 as never, { path: "/data/run/ws.wsp" }, "project-1");
  const result2 = out2.result as { samples: { loaded: boolean }[]; warnings: string[] };
  eq(result2.samples[0].loaded, false, "missing FCS reports not loaded");
  ok(result2.warnings.some((w) => w.includes("Sample A")), "missing FCS is warned by sample name");
  eq(created2.length, 1, "missing-FCS sample node still created with its gates");
}

// ── Reload executor: a saved sample reloads into its own sampleId,
// reapplying compensation + transforms; flow-off refuses ──
async function reloadLegs() {
  const ref = {
    sampleId: "sample-1", sourcePath: "/data/run/sample.fcs", sourceKind: "fcs", name: "Sample A",
    eventCount: 4,
    parameters: [{ name: "CD4", range: 262144 }, { name: "CD8", range: 262144 }],
    compensation: { fluorochromes: ["CD4", "CD8"], spillover: [[1, 0.05], [0.02, 1]], source: "file", applied: true },
    transforms: [{ parameter: "CD4", kind: "arcsinh", params: { cofactor: 150 } }],
    gating: { populations: [{ id: "root", name: "All events", parentId: null }] },
  };
  const calls: string[] = [];
  const deps = {
    getState: () => ({
      nodes: { "sample-1": { id: "sample-1", type: "sample", name: "Sample A", parentId: null, flowSample: ref } },
      rootOrder: ["sample-1"], childOrder: {}, activeNodeId: null, revision: 1, projectName: "lane-c",
    }) as never,
    importFcs: async (path: string, sampleId?: string, name?: string) => {
      calls.push(`import:${path}:${sampleId}`);
      return fakeSummary(path, sampleId!, name) as never;
    },
    applyCompensation: async (id: string) => {
      calls.push(`comp:${id}`);
      return { fluorochromes: ["CD4", "CD8"], spillover: [[1, 0.05], [0.02, 1]], inverse: [[1, 0], [0, 1]], source: "file", applied: true } as never;
    },
    applyFlowTransform: async (id: string, parameter: string) => {
      calls.push(`transform:${id}:${parameter}`);
      return { eventCount: 4, before: {}, after: {} } as never;
    },
    flush: async () => {},
  };
  setFlowEnabled(false);
  await assert.rejects(executeReloadFlowSample(deps as never, { sample_id: "sample-1" }, "project-1"), /FlowJo module is off/);
  n++;
  setFlowEnabled(true);
  const out = await executeReloadFlowSample(deps as never, { sample_id: "sample-1" }, "project-1");
  eq(calls, ["import:/data/run/sample.fcs:sample-1", "comp:sample-1", "transform:sample-1:CD4"],
    "reload imports into the saved sampleId, then reapplies compensation and transforms");
  const result = out.result as { event_count: number; compensation_applied: boolean; transforms_applied: number };
  eq(result.event_count, 4, "reload event count");
  eq(result.compensation_applied, true, "reload reapplies compensation");
  eq(result.transforms_applied, 1, "reload reapplies transforms");
}

// ── Save/reopen: gates, populations, compensation, transforms and the
// flow graph survive serialize -> parse ──
function saveReopenLeg() {
  const sampleRef = {
    sampleId: "sample-1", sourcePath: "/data/run/sample.fcs", sourceKind: "fcs", name: "Sample A",
    eventCount: 4,
    parameters: [{ name: "CD4", range: 262144, bits: 32 }, { name: "CD8", range: 262144, bits: 32 }],
    compensation: { fluorochromes: ["CD4", "CD8"], spillover: [[1, 0.05], [0.02, 1]], source: "file", applied: true },
    transforms: [{ parameter: "CD4", kind: "arcsinh", params: { cofactor: 150, convention: 2 } }],
    gating: {
      populations: [
        { id: "root", name: "All events", parentId: null },
        { id: "cd4pos", name: "CD4+", parentId: "root", predicate: { kind: "range", param: "CD4", min: 100, max: 1000 } },
      ],
    },
  };
  const nodes = {
    "sample-1": { id: "sample-1", type: "sample", name: "Sample A", parentId: null, flowSample: sampleRef },
    "graph-1": {
      id: "graph-1", type: "graph", name: "CD4 vs CD8", parentId: "sample-1", graphType: "flow-dot-plot",
      graphOptions: { flowSampleId: "sample-1", flowXParam: "CD4", flowYParam: "CD8", flowPopulationId: "cd4pos" },
    },
  };
  const text = serializeProjectFile({
    nodes, rootOrder: ["sample-1"], childOrder: { "sample-1": ["graph-1"] },
    activeNodeId: "graph-1", projectName: "lane-c",
  } as never);
  const parsed = parseProjectText(text) as unknown as {
    project: { nodes: Record<string, { type: string; parentId: string | null; flowSample?: typeof sampleRef; graphType?: string; graphOptions?: Record<string, unknown> }> };
  };
  const sample = parsed.project.nodes["sample-1"];
  ok(sample, "sample node survives reopen");
  eq(sample.flowSample?.gating?.populations.map((p) => p.name), ["All events", "CD4+"], "populations survive reopen");
  eq(sample.flowSample?.gating?.populations[1].predicate, { kind: "range", param: "CD4", min: 100, max: 1000 }, "gate predicate survives reopen");
  eq(sample.flowSample?.compensation?.applied, true, "applied compensation survives reopen");
  eq(sample.flowSample?.transforms?.[0].parameter, "CD4", "transform survives reopen");
  const graph = parsed.project.nodes["graph-1"];
  ok(graph, "flow graph survives reopen");
  eq(graph.parentId, "sample-1", "graph stays under its sample");
  eq(graph.graphOptions?.flowXParam, "CD4", "graph x parameter survives reopen");
  eq(graph.graphOptions?.flowPopulationId, "cd4pos", "graph population survives reopen");
}

// ── Source pins: every entry path routes .wsp; the Import picker
// guards flow-off BEFORE opening; associations + dialog filters ──
function sourcePins() {
  const doc = readFileSync("src/store/use-document.ts", "utf8");
  ok(doc.includes("isWspFile"), "use-document routes wsp (Open/OpenWith/load)");
  ok(doc.includes("importWspFile"), "use-document imports wsp files");
  const imp = readFileSync("src/store/document-import.ts", "utf8");
  ok(imp.includes("executeImportFlowWorkspace"), "UI wsp import reuses the workspace executor");
  const importFcsSeg = imp.slice(imp.indexOf("const importFcs ="), imp.indexOf("const importWspFile"));
  ok(
    importFcsSeg.indexOf("isFlowEnabled") >= 0 &&
      importFcsSeg.indexOf("isFlowEnabled") < importFcsSeg.indexOf("chooseFcsFile"),
    "Import FCS picker checks the module before opening",
  );
  const main = readFileSync("src-tauri/src/main.rs", "utf8");
  ok((main.match(/FlowJo Workspace \(WSP\)/g) ?? []).length >= 2, "Open + Import dialog filters include wsp");
  const conf = readFileSync("src-tauri/tauri.conf.json", "utf8");
  ok(/"ext":\s*\[\s*"wsp"\s*\]/.test(conf), "file association for wsp (Open With)");
  const menu = readFileSync("src/app-menu.ts", "utf8");
  ok(menu.includes("Import FlowJo Workspace"), "File menu has Import FlowJo Workspace");
}

await wspLegs();
await reloadLegs();
saveReopenLeg();
sourcePins();
setFlowEnabled(false);
console.log(`fcs-lane-c: ${n} passed`);
