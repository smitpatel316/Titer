/// <reference types="node" />
// Lane G (successor E/F/G): MCP grouped-convert. The grid banner/menu
// converts Excel thousands-grouped cells ("10,000" -> "10000", seq 951)
// and titer_edit_table already exposed the mirror convert-comma-decimals
// op, but no op cleared grouped cells — an agent could not finish a
// paste-from-Excel cleanup. This pin drives the new
// convert-thousands-grouped op through the real dispatch with a fake
// store, plus Rust registration pins.
// Run: `node --import tsx tests/lane-g-grouped-convert.ts`
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { McpJob } from "../src/native";
import { executeEditTable } from "../src/store/mcp-dispatch-tables";
import type { JobDeps } from "../src/store/mcp-dispatch-types";
import type { ProjectNode, TableData } from "../src/store/types";

function harness(data: TableData) {
  const node: ProjectNode = {
    id: "t1", type: "table", name: "Table 1", parentId: null,
    tableType: "column" as ProjectNode["tableType"],
    data: JSON.parse(JSON.stringify(data)) as TableData,
  };
  const state = { nodes: { t1: node }, rootOrder: ["t1"], childOrder: { t1: [] }, revision: 0 };
  const updates: { data: TableData; label: string }[] = [];
  const deps = {
    getState: () => state,
    cacheAnalysisResult: () => {},
    actions: {
      updateTable: (_id: string, next: TableData, label: string) => {
        updates.push({ data: next, label });
        (state.nodes.t1 as ProjectNode).data = next;
        state.revision++;
      },
    },
  } as unknown as JobDeps;
  let seq = 0;
  const job = (args: Record<string, unknown>): McpJob =>
    ({ job_id: `j${++seq}`, project_id: "project-1", action: "edit-table", args, status: "queued" }) as McpJob;
  return { deps, node, updates, job };
}

{
  const h = harness({
    columns: ["Title", "A", "B"],
    rows: [["10,000", "10,000", "1,234.5"], ["r2", "3.5", "-200,000"]],
  });
  await executeEditTable(h.job({ table_id: "t1", op: "convert-thousands-grouped" }), h.deps);
  strictEqual(h.updates.length, 1, "convert dispatches once");
  strictEqual(h.updates[0].label, "Convert Thousands Separators to Numbers");
  deepStrictEqual(h.node.data?.rows, [["10,000", "10000", "1234.5"], ["r2", "3.5", "-200000"]],
    "data cells converted, row title untouched");

  // Second run: nothing left — no-op success, no undo step.
  await executeEditTable(h.job({ table_id: "t1", op: "convert-thousands-grouped" }), h.deps);
  strictEqual(h.updates.length, 1, "already-clean convert is a no-op success");
  console.log("ok - convert-thousands-grouped op (convert + no-op)");
}

{
  // Decimal commas are the mirror op's cells, never this one's.
  const h = harness({ columns: ["Title", "A"], rows: [["r1", "1,5"]] });
  await executeEditTable(h.job({ table_id: "t1", op: "convert-thousands-grouped" }), h.deps);
  strictEqual(h.updates.length, 0, "decimal-comma cell is not a thousands cell");
  console.log("ok - convert-thousands-grouped leaves decimal commas alone");
}

{
  const tools = readFileSync("src-tauri/src/mcp/tools_tables.rs", "utf8");
  ok(tools.includes('"convert-thousands-grouped",'), "Rust op allowlist registers the op");
  ok(tools.includes("convert-thousands-grouped { } strips Excel thousands separators"),
    "tool description documents the op");
  const args = readFileSync("src-tauri/src/mcp/args.rs", "utf8");
  ok(args.includes("convert-thousands-grouped"), "args doc lists the op");
  console.log("ok - Rust registration pins");
}
console.log("lane-g-grouped-convert: all checks passed");
