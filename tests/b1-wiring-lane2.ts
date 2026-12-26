/// <reference types="node" />
// Sweep 173 B1 lane 2 wiring tests: RO-Crate/provenance export,
// project diff + selective merge, script dry-run preview — the UI
// helpers and the MCP job executors, driven with injected deps.
// Run: node --import tsx tests/b1-wiring-lane2.ts
import { deepStrictEqual, ok, rejects, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serializeProjectFile } from "../src/lib/project-file";
import { diffProjects, type ProjectDiffInput } from "../src/lib/project-diff";
import {
  defaultMergeDecisions,
  describeNodeDiff,
  parseIncomingProject,
  provenanceJsonText,
  roCrateExport,
} from "../src/lib/repro-wiring";
import {
  executeApplySelectiveMerge,
  executeDiffProject,
  executeExportRoCrate,
  executePreviewScript,
  executeReadProvenance,
  type ReproDeps,
} from "../src/store/mcp-repro";
import type { DocumentState } from "../src/store/mcp-document";
import type { ProjectNode } from "../src/store/types";
import type { McpJob } from "../src/native";

function table(id: string, name: string, rows: string[][]): ProjectNode {
  return {
    id,
    type: "table",
    name,
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "Ctrl", "Drug"], rows, excluded: ["0,1"] },
  } as unknown as ProjectNode;
}

function makeBase(): ProjectDiffInput {
  return {
    rootOrder: ["t1", "t2"],
    childOrder: { t1: [], t2: [] },
    nodes: {
      t1: table("t1", "ELISA", [
        ["1", "10", "20"],
        ["2", "11", "22"],
      ]),
      t2: table("t2", "Old Sheet", [["1", "5", "6"]]),
    },
  };
}

function makeIncoming(): ProjectDiffInput {
  const inc = JSON.parse(JSON.stringify(makeBase())) as ProjectDiffInput;
  // t1 modified (one cell), t2 removed, t3 added.
  (inc.nodes.t1 as unknown as { data: { rows: string[][] } }).data.rows[0][2] = "25";
  delete inc.nodes.t2;
  delete inc.childOrder.t2;
  inc.nodes.t3 = table("t3", "New Plate", [["1", "9", "9"]]);
  inc.childOrder.t3 = [];
  inc.rootOrder = ["t1", "t3"];
  return inc;
}

function incomingText(): string {
  const inc = makeIncoming();
  return serializeProjectFile({
    nodes: inc.nodes,
    rootOrder: inc.rootOrder,
    childOrder: inc.childOrder,
    activeNodeId: "t1",
  } as Parameters<typeof serializeProjectFile>[0]);
}

function makeState(): DocumentState {
  const base = makeBase();
  return {
    nodes: base.nodes,
    rootOrder: base.rootOrder,
    childOrder: base.childOrder,
    activeNodeId: "t2",
    projectName: "Lane Two",
    tableFolders: [{ id: "f1", name: "Folder", color: "blue" }],
    filePath: "/Users/someone/secret/Lane Two.hlx",
    isDirty: false,
    revision: 1,
  } as DocumentState;
}

const job = (action: string, args: unknown): McpJob => ({
  job_id: "job-1",
  project_id: "project-1",
  action,
  args,
  status: "queued",
});

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
};

await check("parseIncomingProject reads a serialized .hlx and refuses garbage plainly", () => {
  const { incoming } = parseIncomingProject(incomingText(), "other.hlx");
  deepStrictEqual(Object.keys(incoming.nodes).sort(), ["t1", "t3"]);
  throws(() => parseIncomingProject("", "empty.hlx"), /empty or isn't a valid Titer project/);
  throws(() => parseIncomingProject("{not json", "bad.hlx"), /isn't a valid Titer project|bad\.hlx/);
});

await check("defaultMergeDecisions accepts added/modified, rejects removed", () => {
  const report = diffProjects(makeBase(), makeIncoming());
  deepStrictEqual(report.summary, { added: 1, removed: 1, modified: 1, unchanged: 0 });
  deepStrictEqual(defaultMergeDecisions(report), {
    t1: "accept",
    t2: "reject",
    t3: "accept",
  });
  const t1 = report.nodes.find((n) => n.id === "t1")!;
  ok(describeNodeDiff(t1).some((bit) => bit.includes("cell change")));
});

await check("provenanceJsonText carries hashes + excluded counts, never the source path", async () => {
  const state = makeState();
  const text = await provenanceJsonText({
    nodes: state.nodes,
    rootOrder: state.rootOrder,
    childOrder: state.childOrder,
  });
  const parsed = JSON.parse(text) as {
    tables: { id: string; sha256: string; excludedCells: number }[];
  };
  strictEqual(parsed.tables.length, 2);
  ok(parsed.tables.every((t) => /^[0-9a-f]{64}$/.test(t.sha256)));
  strictEqual(parsed.tables.find((t) => t.id === "t1")?.excludedCells, 1);
  ok(!text.includes("/Users/someone/secret"), "provenance must not leak the source path");
});

await check("roCrateExport bundles project, provenance, report and table CSVs", async () => {
  const state = makeState();
  const { bytes, files } = await roCrateExport(
    { nodes: state.nodes, rootOrder: state.rootOrder, childOrder: state.childOrder },
    { title: "Lane Two" },
  );
  ok(bytes.byteLength > 0);
  for (const name of ["ro-crate-metadata.json", "project.hlx", "provenance.json", "report.md"])
    ok(files.includes(name), `archive bundles ${name}: ${files.join(", ")}`);
  ok(files.some((f) => f.endsWith(".csv")), `archive bundles table CSVs: ${files.join(", ")}`);
  ok(
    !new TextDecoder().decode(bytes).includes("/Users/someone/secret"),
    "archive must not leak the source path",
  );
});

await check("MCP read-provenance + export-ro-crate executors", async () => {
  const state = makeState();
  const written: { path: string; bytes: number }[] = [];
  const deps: ReproDeps = {
    getState: () => state,
    writeFile: async (path, data) => {
      written.push({ path, bytes: typeof data === "string" ? data.length : data.byteLength });
    },
  };
  const read = await executeReadProvenance(job("read-provenance", {}), deps);
  const provenance = read.result.provenance as { tables: unknown[] };
  strictEqual(provenance.tables.length, 2);

  const exported = await executeExportRoCrate(
    job("export-ro-crate", { path: "/tmp/Lane Two RO-Crate.zip" }),
    deps,
  );
  strictEqual(exported.result.path, "/tmp/Lane Two RO-Crate.zip");
  ok((exported.result.files as string[]).includes("ro-crate-metadata.json"));
  strictEqual(written.length, 1);
  strictEqual(written[0].bytes, exported.result.bytes);
});

await check("MCP diff-project: changed sheets only, .hlx only", async () => {
  const deps: ReproDeps = {
    getState: () => makeState(),
    readText: async () => incomingText(),
  };
  const { result } = await executeDiffProject(
    job("diff-project", { path: "/tmp/other.hlx" }),
    deps,
  );
  deepStrictEqual(result.summary, { added: 1, removed: 1, modified: 1, unchanged: 0 });
  strictEqual((result.nodes as unknown[]).length, 3);
  ok(String(result.markdown).includes("New Plate"));
  await rejects(
    executeDiffProject(job("diff-project", { path: "/tmp/other.prism" }), deps),
    /not a \.hlx project file/,
  );
});

await check("MCP apply-selective-merge applies accepted only, one dispatch, keeps folders", async () => {
  const state = makeState();
  let applied: Parameters<NonNullable<ReproDeps["mergeProject"]>>[0] | null = null;
  let flushed = false;
  const deps: ReproDeps = {
    getState: () => state,
    readText: async () => incomingText(),
    mergeProject: (doc) => {
      applied = doc;
    },
    flush: async () => {
      flushed = true;
    },
  };
  const { result } = await executeApplySelectiveMerge(
    job("apply-selective-merge", {
      path: "/tmp/other.hlx",
      decisions: { t1: "accept", t3: "accept", t2: "reject" },
    }),
    deps,
  );
  deepStrictEqual((result.applied_ids as string[]).sort(), ["t1", "t3"]);
  deepStrictEqual(result.rejected_ids, ["t2", "__folders__"]);
  ok(applied, "mergeProject dispatched");
  const doc = applied as unknown as {
    nodes: Record<string, ProjectNode>;
    activeNodeId: string | null;
    tableFolders?: unknown;
  };
  deepStrictEqual(Object.keys(doc.nodes).sort(), ["t1", "t2", "t3"]);
  strictEqual(
    (doc.nodes.t1 as unknown as { data: { rows: string[][] } }).data.rows[0][2],
    "25",
    "accepted modification landed",
  );
  strictEqual(doc.activeNodeId, "t2", "active sheet preserved");
  deepStrictEqual(doc.tableFolders, state.tableFolders);
  ok(flushed);
});

await check("MCP apply-selective-merge refuses stale ids and bad values; no-op dispatches nothing", async () => {
  const state = makeState();
  let dispatched = false;
  const deps: ReproDeps = {
    getState: () => state,
    readText: async () => incomingText(),
    mergeProject: () => {
      dispatched = true;
    },
  };
  await rejects(
    executeApplySelectiveMerge(
      job("apply-selective-merge", { path: "/tmp/other.hlx", decisions: { nope: "accept" } }),
      deps,
    ),
    /does not list.*run titer_diff_project again/s,
  );
  await rejects(
    executeApplySelectiveMerge(
      job("apply-selective-merge", { path: "/tmp/other.hlx", decisions: { t1: "maybe" } }),
      deps,
    ),
    /must be "accept" or "reject"/,
  );
  const { result } = await executeApplySelectiveMerge(
    job("apply-selective-merge", {
      path: "/tmp/other.hlx",
      decisions: { t1: "reject", t2: "reject", t3: "reject" },
    }),
    deps,
  );
  deepStrictEqual(result.applied_ids, []);
  strictEqual(dispatched, false, "nothing accepted = no store dispatch, no undo step");
});

await check("MCP preview-script reports without mutating; failure is ok:false, no previewDoc", () => {
  const state = makeState();
  const before = JSON.stringify(state.nodes);
  const deps: ReproDeps = { getState: () => state };
  const { result } = executePreviewScript(
    job("preview-script", { script: "GoTo D 1\nDuplicateDataTable" }),
    deps,
  );
  strictEqual(result.ok, true);
  ok(!("previewDoc" in result), "the clone never crosses the job boundary");
  ok(String(result.markdown).length > 0);
  strictEqual(JSON.stringify(state.nodes), before, "preview mutated nothing");

  const failed = executePreviewScript(
    job("preview-script", { script: "NoSuchCommandXYZ" }),
    deps,
  );
  strictEqual(failed.result.ok, false);
  ok(!("previewDoc" in failed.result));

  throws(
    () => executePreviewScript(job("preview-script", { script: "GoTo D 1", files: { "a.csv": 3 } }), deps),
    /must be the file's text contents/,
  );
});

await check("wiring pins: menu, dialog, dispatch, groups, writable extensions", () => {
  const read = (path: string) => readFileSync(path, "utf8");
  const menu = read("src/app-menu.ts");
  for (const label of ["Compare with Project File", "Export RO-Crate Archive", "Export Provenance Manifest"])
    ok(menu.includes(label), `File menu carries ${label}`);
  ok(read("src/components/script-dialog.tsx").includes("Preview (Dry Run)"));
  ok(read("src/components/project-diff-dialog.tsx").includes("defaultMergeDecisions"));
  const dispatch = read("src/store/mcp-dispatch.ts");
  for (const action of ["read-provenance", "export-ro-crate", "diff-project", "apply-selective-merge", "preview-script"])
    ok(dispatch.includes(`case "${action}"`), `dispatch carries ${action}`);
  const settings = read("src-tauri/src/mcp/settings.rs");
  for (const tool of ["titer_read_provenance", "titer_preview_script", "titer_export_ro_crate", "titer_diff_project", "titer_apply_selective_merge"])
    ok(settings.includes(`"${tool}"`), `${tool} is grouped`);
  const chat = read("src-tauri/src/ai_chat_tools.rs");
  ok(chat.includes('"titer_preview_script"'), "preview is never offered to chat");
  ok(chat.includes('"titer_diff_project"'), "diff is excluded from the chat default set");
  // The shell writable allowlists mirror, and now carry zip + json.
  for (const path of ["src/native.ts", "src-tauri/src/file_io.rs"]) {
    const text = read(path);
    ok(text.includes('"zip"') && text.includes('"json"'), `${path} allows zip + json writes`);
  }
});

console.log(`\nb1-wiring-lane2: ${passed} checks passed`);
