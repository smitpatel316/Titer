/// <reference types="node" />
// Plane 6 lane D — equivalence audit pins for the two grid-menu ops that
// had no MCP route on origin/main (bc400c17):
//
//   paste-names       grid menu "Paste Column/Group/Data Set Names"
//                     (grid.tsx pasteNamesAt -> table-data pasteNames)
//   rename-subgroup   nested-table subgroup inline rename
//                     (grid.tsx -> table-data renameSubgroup)
//
// Cross-route pin: the UI helper and the MCP dispatch route
// (executeJob "edit-table") must land on the same normalized outcome —
// same columns, same undo label — and refusals must throw with the
// table untouched and no undo step spent. rename-group is the control
// (already at parity): its pin passes on base and must keep passing.
//
// Run: node --import tsx tests/plane6/equivalence-audit.ts

import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer, type Action } from "../../src/store/use-project-store";
import { pasteNames, renameGroup, renameSubgroup } from "../../src/views/tables/table-data";
import type { TableData } from "../../src/store/types";

let failures = 0;
let checks = 0;
function check(name: string, cond: boolean, detail = ""): void {
  checks++;
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_h${String(++n).padStart(7, "0")}`;
  const dispatch = (action: Action) => {
    s = reducer(s, action);
  };
  const tableData = (id: string): TableData | undefined => {
    const node = s.nodes[id];
    return node?.type === "table" ? node.data : undefined;
  };
  return { state: () => s, dispatch, gen, tableData };
}

type Store = ReturnType<typeof headlessStore>;

function mcpDeps(store: Store): JobDeps {
  const never = (): never => {
    throw new Error("unused in this lane");
  };
  return {
    getState: () => {
      const s = store.state();
      return {
        nodes: s.nodes,
        rootOrder: s.rootOrder,
        childOrder: s.childOrder,
        activeNodeId: s.activeNodeId,
        filePath: s.filePath,
        isDirty: s.isDirty,
        revision: s.revision,
        past: s.past,
        future: s.future,
      };
    },
    cacheAnalysisResult: never,
    createAnalysis: never,
    actions: {
      createTable: never,
      createTableWithData: (tableType: string, data: TableData, name: string) => {
        const id = store.gen("table");
        store.dispatch({ type: "createTable", id, tableType: tableType as never, data, name });
      },
      createSimulatedTable: never,
      updateTable: (id: string, data: TableData, label: string, move?: never) =>
        store.dispatch({ type: "updateTable", id, data, label, ...(move ? { move } : {}) } as never),
      removeDataSet: never,
      convertTableToNested: never,
      convertNestedImportToNested: never,
      duplicateFamily: never,
      duplicateNode: never,
      renameNode: (id: string, name: string) => store.dispatch({ type: "rename", id, name }),
      removeNode: never,
      reorderTables: never,
      reorderChildren: never,
      undo: () => store.dispatch({ type: "undo" }),
      redo: () => store.dispatch({ type: "redo" }),
      createGraph: never,
      updateGraph: never,
      setGraphSources: never,
      repointAnalysis: never,
      changeGraphType: never,
      cloneGraph: never,
      unifyGraphs: never,
      createFigure: never,
      updateFigure: never,
      createInfoSheet: never,
      updateInfoSheet: never,
      mergeProject: never,
      setGraphFrozen: never,
      addDrawingObject: never,
      updateDrawingObject: never,
      deleteDrawingObject: never,
      arrangeDrawingObjects: never,
      saveLayout: never,
      applyLayout: never,
      renameLayout: never,
      updateLayout: never,
      deleteLayout: never,
      getTabEntries: () => [],
      openTab: never,
      closeTab: never,
      activateTab: never,
    } as unknown as JobDeps["actions"],
  } as unknown as JobDeps;
}

const job = (action: string, args: unknown, id = "job-plane6") => ({
  job_id: id,
  project_id: "project-1",
  action,
  args,
  status: "queued" as const,
});

async function expectThrow(name: string, fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    check(name, err instanceof Error, String(err));
    return err instanceof Error ? err.message : String(err);
  }
  check(name, false, "did not throw");
  return "";
}

const COLUMN_TABLE: TableData = {
  columns: ["Title", "A", "B"],
  rows: [
    ["r1", "1", "2"],
    ["r2", "3", "4"],
  ],
};

const GROUPED_TABLE: TableData = {
  columns: ["Title", "G1:Y1", "G1:Y2", "G2:Y1", "G2:Y2"],
  rows: [["r1", "1", "2", "3", "4"]],
  groups: 2,
  replicates: 2,
};

const NESTED_TABLE: TableData = {
  columns: [
    "Title",
    "A:S1:R1", "A:S1:R2", "A:S2:R1", "A:S2:R2",
    "B:S1:R1", "B:S1:R2", "B:S2:R1", "B:S2:R2",
  ],
  rows: [["r1", "1", "2", "3", "4", "5", "6", "7", "8"]],
  groups: 2,
  subgroups: 2,
  replicates: 2,
};

function seed(store: Store, tableType: string, data: TableData): string {
  const id = store.gen("table");
  store.dispatch({ type: "createTable", id, tableType: tableType as never, data, name: "T" });
  return id;
}

// ── paste-names ────────────────────────────────────────────────────────

async function testPasteNamesColumn(): Promise<void> {
  const ui = pasteNames(COLUMN_TABLE, "column", 1, "Alpha\tBeta");
  check("paste-names UI route: helper succeeds", !("problem" in ui), JSON.stringify(ui));

  const store = headlessStore();
  const id = seed(store, "column", COLUMN_TABLE);
  const pastBefore = store.state().past.length;
  await executeJob(
    job("edit-table", { table_id: id, op: "paste-names", column: 1, text: "Alpha\tBeta" }),
    mcpDeps(store),
  );
  const viaMcp = store.tableData(id);
  check(
    "paste-names MCP route lands on the UI columns",
    JSON.stringify(viaMcp?.columns) === JSON.stringify(!("problem" in ui) ? ui.data.columns : []),
    `mcp=${JSON.stringify(viaMcp?.columns)} ui=${JSON.stringify(!("problem" in ui) ? ui.data.columns : [])}`,
  );
  check(
    "paste-names undo label matches the grid menu",
    store.state().past.at(-1)?.label === "Paste Names" && store.state().past.length === pastBefore + 1,
    `label=${store.state().past.at(-1)?.label}`,
  );
}

async function testPasteNamesGrouped(): Promise<void> {
  const ui = pasteNames(GROUPED_TABLE, "grouped", 1, "Alpha\nBeta");
  check("paste-names grouped UI route: helper succeeds", !("problem" in ui), JSON.stringify(ui));

  const store = headlessStore();
  const id = seed(store, "grouped", GROUPED_TABLE);
  await executeJob(
    job("edit-table", { table_id: id, op: "paste-names", column: 1, text: "Alpha\nBeta" }),
    mcpDeps(store),
  );
  check(
    "paste-names grouped MCP route renames the groups like the UI",
    JSON.stringify(store.tableData(id)?.columns) ===
      JSON.stringify(!("problem" in ui) ? ui.data.columns : []),
    `mcp=${JSON.stringify(store.tableData(id)?.columns)}`,
  );
}

async function testPasteNamesRefusals(): Promise<void> {
  const store = headlessStore();
  const id = seed(store, "column", COLUMN_TABLE);
  const pastBefore = store.state().past.length;
  const msg = await expectThrow("paste-names duplicate names refuse", () =>
    executeJob(
      job("edit-table", { table_id: id, op: "paste-names", column: 1, text: "Alpha\tAlpha" }),
      mcpDeps(store),
    ),
  );
  check("paste-names refusal carries the helper's problem", /both be named/.test(msg), msg);
  check(
    "paste-names refusal leaves the table and undo stack untouched",
    JSON.stringify(store.tableData(id)?.columns) === JSON.stringify(COLUMN_TABLE.columns) &&
      store.state().past.length === pastBefore,
  );
  const msg2 = await expectThrow("paste-names without text refuses", () =>
    executeJob(job("edit-table", { table_id: id, op: "paste-names", column: 1 }), mcpDeps(store)),
  );
  check("paste-names missing-text refusal names the field", /text/.test(msg2), msg2);
}

// ── rename-subgroup ────────────────────────────────────────────────────

async function testRenameSubgroup(): Promise<void> {
  const uiNext = renameSubgroup(NESTED_TABLE, "A", "S1", "Mouse 1");

  const store = headlessStore();
  const id = seed(store, "nested", NESTED_TABLE);
  await executeJob(
    job("edit-table", { table_id: id, op: "rename-subgroup", column: 1, name: "Mouse 1" }),
    mcpDeps(store),
  );
  check(
    "rename-subgroup MCP route lands on the UI columns (group A only)",
    JSON.stringify(store.tableData(id)?.columns) === JSON.stringify(uiNext.columns),
    `mcp=${JSON.stringify(store.tableData(id)?.columns)} ui=${JSON.stringify(uiNext.columns)}`,
  );
  check(
    "rename-subgroup undo label matches the grid inline edit",
    store.state().past.at(-1)?.label === "Rename Subgroup",
    `label=${store.state().past.at(-1)?.label}`,
  );
}

async function testRenameSubgroupRefusals(): Promise<void> {
  const store = headlessStore();
  const colId = seed(store, "column", COLUMN_TABLE);
  const msg = await expectThrow("rename-subgroup on a column table refuses", () =>
    executeJob(
      job("edit-table", { table_id: colId, op: "rename-subgroup", column: 1, name: "X" }),
      mcpDeps(store),
    ),
  );
  check("rename-subgroup refusal says nested-only", /nested/.test(msg), msg);

  const nestedId = seed(store, "nested", NESTED_TABLE);
  const pastBefore = store.state().past.length;
  const msg2 = await expectThrow("rename-subgroup to a sibling subgroup refuses", () =>
    executeJob(
      job("edit-table", { table_id: nestedId, op: "rename-subgroup", column: 1, name: "S2" }),
      mcpDeps(store),
    ),
  );
  check("rename-subgroup duplicate refusal names the clash", /already/.test(msg2), msg2);
  check(
    "rename-subgroup refusal leaves the table and undo stack untouched",
    JSON.stringify(store.tableData(nestedId)?.columns) === JSON.stringify(NESTED_TABLE.columns) &&
      store.state().past.length === pastBefore,
  );
}

// ── control: rename-group (parity already on base) ─────────────────────

async function testRenameGroupControl(): Promise<void> {
  const store = headlessStore();
  const id = seed(store, "grouped", GROUPED_TABLE);
  await executeJob(
    job("edit-table", { table_id: id, op: "rename-group", column: 1, name: "Alpha" }),
    mcpDeps(store),
  );
  check(
    "control rename-group MCP lands on the UI helper outcome",
    JSON.stringify(store.tableData(id)?.columns) ===
      JSON.stringify(renameGroup(GROUPED_TABLE, "G1", "Alpha").columns),
    `mcp=${JSON.stringify(store.tableData(id)?.columns)}`,
  );
}

async function testUnknownOpListsNewOps(): Promise<void> {
  const store = headlessStore();
  const id = seed(store, "column", COLUMN_TABLE);
  const msg = await expectThrow("unknown edit op refuses", () =>
    executeJob(job("edit-table", { table_id: id, op: "bogus-op" }), mcpDeps(store)),
  );
  check(
    "unknown-op error lists paste-names and rename-subgroup",
    msg.includes("paste-names") && msg.includes("rename-subgroup"),
    msg,
  );
}

await testPasteNamesColumn();
await testPasteNamesGrouped();
await testPasteNamesRefusals();
await testRenameSubgroup();
await testRenameSubgroupRefusals();
await testRenameGroupControl();
await testUnknownOpListsNewOps();

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
