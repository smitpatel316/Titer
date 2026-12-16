// Lane B (plane4/postland-legs) pins — #140 post-land legs stacked on
// origin/plane2/guidance-workflows: Rust MCP tools
// (titer_batch_run_analysis / titer_run_workflow / titer_draft_workflow),
// the saved-workflow library + on-import hookup, 762 loud rename refusal,
// 779 Ctrl+Shift+F2 nested top-group rename. 782 is pinned in
// tests/ui/undo-routing4.spec.ts (DOM level).
//
// Run standalone: node --import tsx tests/plane4/postland-legs.ts
// No webR: the run-workflow pin injects a fake runner through JobDeps.run.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  getSavedWorkflow,
  listSavedWorkflows,
  parseSavedWorkflowText,
  removeSavedWorkflow,
  saveSavedWorkflow,
  savedWorkflowText,
  type WorkflowLibraryStorage,
} from "../../src/lib/workflow-library";
import {
  executeDraftWorkflow,
  executeRunWorkflow,
} from "../../src/store/mcp-dispatch-project";
import { runWorkflowsOnImport } from "../../src/store/workflow-host";
import type { Workflow } from "../../src/workflows/types";
import type { TableData } from "../../src/store/types";

let failures = 0;
let total = 0;
function check(name: string, cond: boolean, detail = ""): void {
  total++;
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const memStorage = (): WorkflowLibraryStorage => {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
};

const table: TableData = {
  columns: ["Title", "Control", "Drug"],
  rows: [
    ["r1", "1", "2"],
    ["r2", "3", "4"],
    [null, null, null],
  ],
} as TableData;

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
};

// ── Saved-workflow library ──────────────────────────────────────────────
{
  const storage = memStorage();
  check("library: empty at start", eq(listSavedWorkflows(storage), []));
  const saved = saveSavedWorkflow(workflow, storage);
  check("library: valid workflow saves", saved.ok === true);
  check("library: list reads it back", eq(listSavedWorkflows(storage).map((w) => w.id), ["wf-clean"]));
  check("library: get by id", getSavedWorkflow("wf-clean", storage)?.name === "Clean import");
  const replaced = saveSavedWorkflow({ ...workflow, name: "Clean import v2" }, storage);
  check(
    "library: same id replaces, never duplicates",
    replaced.ok === true && listSavedWorkflows(storage).length === 1 && getSavedWorkflow("wf-clean", storage)?.name === "Clean import v2",
  );
  const invalid = saveSavedWorkflow({ id: "bad", name: "Bad", steps: [] } as unknown as Workflow, storage);
  check("library: invalid workflow refused with issues", invalid.ok === false && !listSavedWorkflows(storage).some((w) => w.id === "bad"));
  check("library: remove reports true then false", removeSavedWorkflow("wf-clean", storage) === true && removeSavedWorkflow("wf-clean", storage) === false);
  const corrupt = memStorage();
  corrupt.setItem("titer.savedWorkflows.v1", "{not json");
  check("library: corrupt store reads empty, never throws", eq(listSavedWorkflows(corrupt), []));
  const roundTrip = parseSavedWorkflowText(savedWorkflowText(workflow));
  check("library: file text round-trips", roundTrip.ok === true && roundTrip.workflow.id === "wf-clean");
  check("library: garbage text refused", parseSavedWorkflowText("hello").ok === false);
}

// ── Draft executor (pure validation) ────────────────────────────────────
{
  const job = { id: "j1", project_id: "project-1", action: "draft-workflow", args: { workflow } } as never;
  const deps = { getState: () => ({ nodes: {}, revision: 0 }) } as never;
  const out = await executeDraftWorkflow(job, deps);
  const result = out.result as { valid: boolean; file?: string };
  check("draft: valid recipe is valid", result.valid === true);
  const parsed = typeof result.file === "string" ? parseSavedWorkflowText(result.file) : null;
  check("draft: file text parses back to the same workflow", parsed?.ok === true && parsed.workflow.id === "wf-clean");

  const badJob = {
    id: "j2",
    project_id: "project-1",
    action: "draft-workflow",
    args: { workflow: { id: "", name: "", steps: [] } },
  } as never;
  const bad = await executeDraftWorkflow(badJob, deps);
  const badResult = bad.result as { valid: boolean; issues: unknown[] };
  check("draft: invalid recipe reports issues, does not throw", badResult.valid === false && badResult.issues.length >= 2);
}

// ── Run executor (fake store actions, no webR) ──────────────────────────
function fakeRunDeps() {
  const nodes: Record<string, { id: string; type: string; name: string; data?: TableData }> = {};
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-${++seq}`;
  const actions = {
    createTableWithData: (_t: string, data: TableData, name: string) => {
      const id = nextId("table");
      nodes[id] = { id, type: "table", name, data };
      return id;
    },
    updateTable: (id: string, data: TableData) => {
      if (nodes[id]) nodes[id] = { ...nodes[id], data };
    },
    createGraph: () => nextId("graph"),
    createFigure: () => nextId("figure"),
    updateFigure: () => undefined,
    renameNode: (id: string, name: string) => {
      if (nodes[id]) nodes[id] = { ...nodes[id], name };
    },
  };
  const deps = {
    getState: () => ({ nodes, rootOrder: Object.keys(nodes), childOrder: {}, revision: seq }),
    createAnalysis: () => nextId("analysis"),
    renameNode: actions.renameNode,
    actions,
    run: async () => ({ stats: [] }),
  } as never;
  return { deps, nodes, actions };
}
{
  const { deps, nodes } = fakeRunDeps();
  const job = {
    id: "j3",
    project_id: "project-1",
    action: "run-workflow",
    args: { workflow, inputs: [table] },
  } as never;
  const out = await executeRunWorkflow(job, deps);
  const result = out.result as { report: { status: string; steps: { status: string }[] } };
  check("run: import+clean workflow succeeds", result.report.status === "succeeded", JSON.stringify(result.report));
  check("run: every step succeeded", result.report.steps.every((s) => s.status === "succeeded"));
  const created = Object.values(nodes);
  check("run: the clean step wrote back (empty row dropped)", created.length === 1 && (created[0].data?.rows.length ?? 99) === 2);

  // On-import hookup logic: matching trigger runs, non-matching doesn't.
  const { nodes: nodes2, actions: actions2 } = fakeRunDeps();
  const hostDeps = {
    createTableWithData: (t: never, d: TableData, n: string) =>
      actions2.createTableWithData(t as string, d, n),
    getNode: (id: string) => Object.values(nodes2).find((n) => n.id === id) as never,
    // Clean-applied guard (sweep 129 M2) reads the table back: the mock
    // must actually apply the clean, like the real store.
    updateTable: (id: string, d: TableData) => actions2.updateTable(id, d),
    createAnalysis: () => "a-1",
    renameNode: () => undefined,
    createGraph: () => "g-1",
    createFigure: () => "f-1",
    updateFigure: () => undefined,
  };
  const reports = await runWorkflowsOnImport(hostDeps, [workflow], "column", table);
  check("import hookup: trigger-matching saved workflow runs on import", reports.length === 1 && reports[0].status === "succeeded");
  const xyReports = await runWorkflowsOnImport(hostDeps, [workflow], "xy", table);
  check("import hookup: non-matching table type does not run", xyReports.length === 0);
}

// ── Source pins: Rust tools, settings, dispatch kinds, 762, 779 ────────
const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
{
  const tools = read("src-tauri/src/mcp/tools_analyses.rs");
  for (const name of ["titer_batch_run_analysis", "titer_run_workflow", "titer_draft_workflow"]) {
    check(`rust: ${name} registered`, tools.includes(`name = "${name}"`));
  }
  for (const kind of ['"batch-run-analysis"', '"run-workflow"', '"draft-workflow"']) {
    check(`rust: job kind ${kind} dispatched`, tools.includes(kind));
  }
  const settings = read("src-tauri/src/mcp/settings.rs");
  check(
    "rust: all three tools in the analyses allowlist",
    ["titer_batch_run_analysis", "titer_run_workflow", "titer_draft_workflow"].every((n) => settings.includes(`"${n}"`)),
  );
  const args = read("src-tauri/src/mcp/args.rs");
  check("rust: args structs exist", ["BatchRunAnalysisArgs", "RunWorkflowArgs", "DraftWorkflowArgs"].every((n) => args.includes(`pub struct ${n}`)));

  const dispatch = read("src/store/mcp-dispatch.ts");
  check("ts: run-workflow + draft-workflow cases wired", dispatch.includes('case "run-workflow"') && dispatch.includes('case "draft-workflow"'));

  const tables = read("src/store/mcp-dispatch-tables.ts");
  check("import: saved-workflow hookup wired into import-data-file", tables.includes("runWorkflowsOnImport") && tables.includes("listSavedWorkflows"));

  const sidebar = read("src/components/project-sidebar.tsx");
  check(
    "762: sidebar rename refusal is loud (named alert, editor stays)",
    sidebar.includes("That name is already taken") && sidebar.includes("the rename was not applied"),
  );

  const grid = read("src/views/tables/grid.tsx");
  check(
    "779: Ctrl+Shift+F2 renames the nested top group; Shift+F2 unchanged",
    grid.includes('e.key === "F2" && e.shiftKey && e.ctrlKey && nested') &&
      grid.includes("startRenameGroup(active.c)") &&
      grid.includes('e.key === "F2" && e.shiftKey) startRename(active.c)'),
  );
}

console.log(`\n${total - failures}/${total} checks pass`);
if (failures) process.exit(1);
