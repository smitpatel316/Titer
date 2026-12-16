/// <reference types="node" />
// Pin tests for plane5/tables-mcp: MCP legs for the #139 table features
// (sort rows seq 334, subcolumn titles seq 335, integer entry seq 337,
// row-title visibility seq 338, compatibility preflight seq 328),
// stacked on plane2/tables-surface. The pure functions landed in #139;
// this pin drives the MCP dispatch layer (executeEditTable new ops,
// executeWriteTable/paste-transposed/generate-series integer guards,
// executeCheckTableCompatibility) with a fake store, plus Rust source
// pins for registration.
//
// Run: `node --import tsx tests/plane5/tables-mcp.ts`
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { McpJob } from "../../src/native";
import {
  executeCheckTableCompatibility,
  executeEditTable,
  executeWriteTable,
} from "../../src/store/mcp-dispatch-tables";
import type { JobDeps } from "../../src/store/mcp-dispatch-types";
import type { ProjectNode, TableData } from "../../src/store/types";

interface Harness {
  deps: JobDeps;
  node: ProjectNode;
  updates: { data: TableData; label: string; move: unknown }[];
  job: (args: Record<string, unknown>) => McpJob;
}

function harness(data: TableData, extra: Partial<ProjectNode> = {}, tableType?: string): Harness {
  const node: ProjectNode = {
    id: "t1",
    type: "table",
    name: "Table 1",
    parentId: null,
    tableType: (tableType ?? "column") as ProjectNode["tableType"],
    data: JSON.parse(JSON.stringify(data)) as TableData,
    ...extra,
  };
  const state = {
    nodes: { t1: node },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    revision: 0,
  };
  const updates: Harness["updates"] = [];
  const deps = {
    getState: () => state,
    cacheAnalysisResult: () => {},
    actions: {
      updateTable: (_id: string, next: TableData, label: string, move?: unknown) => {
        updates.push({ data: next, label, move });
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

const rejects = async (p: Promise<unknown>, pattern: RegExp, what: string) => {
  try {
    await p;
  } catch (err) {
    ok(pattern.test(err instanceof Error ? err.message : String(err)), `${what}: refusal names it (${pattern}): ${String(err)}`);
    return;
  }
  throw new Error(`${what}: should have refused but succeeded`);
};

// ── 1. sort-rows ─────────────────────────────────────────────────────────
{
  const h = harness({
    columns: ["Title", "V"],
    rows: [["r1", "3"], ["r2", "1"], ["r3", ""], ["r4", "2"]],
  });
  await executeEditTable(h.job({ table_id: "t1", op: "sort-rows", column: 1, direction: "asc" }), h.deps);
  strictEqual(h.updates.length, 1, "sort-rows dispatches once");
  deepStrictEqual(h.node.data?.rows.map((r) => r[0]), ["r2", "r4", "r1", "r3"], "sort asc: numeric order, blank last");
  const move = h.updates[0].move as { rows?: (r: number) => number | null };
  ok(move.rows, "sort-rows carries a TableMove");
  strictEqual(move.rows!(0), 2, "old row 0 (r1) lands at index 2");

  await executeEditTable(h.job({ table_id: "t1", op: "sort-rows", column: 1, direction: "desc" }), h.deps);
  deepStrictEqual(h.node.data?.rows.map((r) => r[0]), ["r1", "r4", "r2", "r3"], "sort desc: reverse numeric, blank still last");

  const before = h.updates.length;
  await executeEditTable(h.job({ table_id: "t1", op: "sort-rows", column: 1, direction: "desc" }), h.deps);
  strictEqual(h.updates.length, before, "already-sorted sort-rows is a no-op success (no dispatch)");

  await rejects(
    executeEditTable(h.job({ table_id: "t1", op: "sort-rows", column: 9 }), h.deps),
    /has no column 9/,
    "sort-rows bad column",
  );
  await rejects(
    executeEditTable(h.job({ table_id: "t1", op: "sort-rows", column: 1, direction: "sideways" }), h.deps),
    /direction/,
    "sort-rows bad direction",
  );
  console.log("ok - sort-rows op (asc/desc/no-op/refusals)");
}

// ── 2. sort-rows refusal over row bands ──────────────────────────────────
{
  const h = harness(
    {
      columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
      rows: [["r1", "2", "2", "2", "2"], ["r2", "1", "1", "1", "1"]],
      groups: 2,
      replicates: 2,
      rowGroups: [{ name: "R1", count: 1 }, { name: "R2", count: 1 }],
    },
    {},
    "grouped",
  );
  await rejects(
    executeEditTable(h.job({ table_id: "t1", op: "sort-rows", column: 1 }), h.deps),
    /bands.*stay together/i,
    "sort-rows over rowGroups",
  );
  strictEqual(h.updates.length, 0, "refused sort dispatches nothing");
  console.log("ok - sort-rows rowGroups refusal is loud");
}

// ── 3. rename-subcolumn ──────────────────────────────────────────────────
{
  const h = harness(
    {
      columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
      rows: [["r1", "1", "2", "3", "4"]],
      groups: 2,
      replicates: 2,
    },
    {},
    "grouped",
  );
  await executeEditTable(h.job({ table_id: "t1", op: "rename-subcolumn", column: 2, name: "SD" }), h.deps);
  strictEqual(h.node.data?.columns[2], "A:SD", "subcolumn suffix renamed");
  const move = h.updates[0].move as { renamed?: Record<string, string> };
  deepStrictEqual(move.renamed, { "A:Y2": "A:SD" }, "rename carries the column rename move");

  await rejects(
    executeEditTable(h.job({ table_id: "t1", op: "rename-subcolumn", column: 1, name: "SD" }), h.deps),
    /already/,
    "rename-subcolumn duplicate refusal",
  );
  await rejects(
    executeEditTable(h.job({ table_id: "t1", op: "rename-subcolumn", column: 1, name: "bad:title" }), h.deps),
    /without a “:”/,
    "rename-subcolumn colon refusal",
  );
  const before = h.updates.length;
  await executeEditTable(h.job({ table_id: "t1", op: "rename-subcolumn", column: 2, name: "SD" }), h.deps);
  strictEqual(h.updates.length, before, "rename-subcolumn to current suffix is a no-op");

  const plain = harness({ columns: ["Title", "V"], rows: [["", "1"]] });
  await rejects(
    executeEditTable(plain.job({ table_id: "t1", op: "rename-subcolumn", column: 1, name: "SD" }), plain.deps),
    /no subcolumn title/,
    "rename-subcolumn on a plain column",
  );
  console.log("ok - rename-subcolumn op + refusals");
}

// ── 4. set-integer-column + write guards ─────────────────────────────────
{
  const h = harness({
    columns: ["Title", "Count", "Val"],
    rows: [["", "1", "1.5"], ["", "2", "2.5"]],
  });
  await executeEditTable(h.job({ table_id: "t1", op: "set-integer-column", column: 1, integer: true }), h.deps);
  strictEqual(h.node.data?.integerColumns?.["Count"], true, "integer declaration set");

  const before = h.updates.length;
  await executeEditTable(h.job({ table_id: "t1", op: "set-integer-column", column: 1, integer: true }), h.deps);
  strictEqual(h.updates.length, before, "set-integer-column no-op when already set");

  // Fractional write into the declared column refuses whole, naming cells.
  await rejects(
    executeWriteTable(
      h.job({
        table_id: "t1",
        columns: ["Title", "Count", "Val"],
        rows: [["", "1", "9.9"], ["", "2.5", "2.5"]],
      }),
      h.deps,
    ),
    /“2\.5” at row 1, column 1/,
    "write-table fraction into integer column",
  );
  strictEqual(h.node.data?.rows[1]?.[1], "2", "refused write left the table untouched");

  // Whole-valued texts pass ("2.0", "1e3" are whole, never rounded).
  await executeWriteTable(
    h.job({
      table_id: "t1",
      columns: ["Title", "Count", "Val"],
      rows: [["", "1.0", "9.9"], ["", "1e3", "2.5"]],
    }),
    h.deps,
  );
  strictEqual(h.node.data?.integerColumns?.["Count"], true, "declaration carries over a replace");

  // A fraction that already sat in the cell before the write is
  // pre-existing data: rewriting it (changing another column) stands.
  const pre = harness({
    columns: ["Title", "Count", "Val"],
    rows: [["", "1.5", "1"], ["", "2", "2"]],
    integerColumns: { Count: true },
  });
  await executeWriteTable(
    pre.job({
      table_id: "t1",
      columns: ["Title", "Count", "Val"],
      rows: [["", "1.5", "9"], ["", "2", "2"]],
    }),
    pre.deps,
  );
  strictEqual(pre.node.data?.rows[0]?.[2], "9", "pre-existing fraction does not brick unrelated writes");

  // paste-transposed + generate-series guards.
  await rejects(
    executeEditTable(
      h.job({ table_id: "t1", op: "paste-transposed", rows: [["7", "8.5"]], at_row: 0, at_col: 1 }),
      h.deps,
    ),
    /8\.5.*column 1|row 1, column 1/,
    "paste-transposed fraction into integer column",
  );
  await rejects(
    executeEditTable(
      h.job({ table_id: "t1", op: "generate-series", column: 1, at: 0, count: 3, first: 0, step: 0.5 }),
      h.deps,
    ),
    /integer-only/,
    "generate-series fraction into integer column",
  );

  // Clearing the declaration reopens entry.
  await executeEditTable(h.job({ table_id: "t1", op: "set-integer-column", column: 1, integer: false }), h.deps);
  strictEqual(h.node.data?.integerColumns, undefined, "integer declaration cleared");
  console.log("ok - set-integer-column + write/paste/series guards");
}

// ── 5. set-row-titles-hidden ─────────────────────────────────────────────
{
  const h = harness({ columns: ["Title", "V"], rows: [["r1", "1"]] });
  await executeEditTable(h.job({ table_id: "t1", op: "set-row-titles-hidden", hidden: true }), h.deps);
  strictEqual(h.node.data?.hideRowTitles, true, "row titles hidden");
  deepStrictEqual(h.node.data?.rows, [["r1", "1"]], "hiding titles changes no data");
  const before = h.updates.length;
  await executeEditTable(h.job({ table_id: "t1", op: "set-row-titles-hidden", hidden: true }), h.deps);
  strictEqual(h.updates.length, before, "set-row-titles-hidden no-op when already hidden");
  await executeEditTable(h.job({ table_id: "t1", op: "set-row-titles-hidden", hidden: false }), h.deps);
  strictEqual(h.node.data?.hideRowTitles, undefined, "row titles shown again");
  await rejects(
    executeEditTable(h.job({ table_id: "t1", op: "set-row-titles-hidden" }), h.deps),
    /hidden/,
    "set-row-titles-hidden needs the flag",
  );
  console.log("ok - set-row-titles-hidden op");
}

// ── 6. Compatibility preflight executor ──────────────────────────────────
{
  const dup = harness({ columns: ["Title", "A", "A"], rows: [["", "1", "2"]] });
  const out = (await executeCheckTableCompatibility(dup.job({ table_id: "t1" }), dup.deps)).result as {
    findings: { code: string; severity: string }[];
    error_count: number;
  };
  ok(out.findings.some((f) => f.code === "duplicate-column-names" && f.severity === "error"), "duplicate names finding");
  ok(out.error_count >= 1, "error_count tallies findings");

  const clean = harness({ columns: ["Title", "A"], rows: [["r1", "1"], ["r2", "2"]] });
  const outClean = (await executeCheckTableCompatibility(clean.job({ table_id: "t1" }), clean.deps)).result as {
    findings: unknown[];
    error_count: number;
  };
  strictEqual(outClean.error_count, 0, "clean table has no errors");
  strictEqual(outClean.findings.length, 0, "clean table has no findings");

  const noted = harness(
    { columns: ["Title", "A"], rows: [["r1", "1"]] },
    { floatingNotes: [{ id: "n1", text: "hi", x: 0, y: 0, color: "yellow" }] as ProjectNode["floatingNotes"] },
  );
  const outNoted = (await executeCheckTableCompatibility(noted.job({ table_id: "t1" }), noted.deps)).result as {
    findings: { code: string }[];
  };
  ok(outNoted.findings.some((f) => f.code === "floating-notes-not-exported"), "floating-notes finding appended");

  await rejects(
    executeCheckTableCompatibility(clean.job({ table_id: "nope" }), clean.deps),
    /[Nn]o table|not a table/,
    "compat on missing table",
  );
  console.log("ok - check-table-compatibility executor");
}

// ── 7. Rust registration source pins ─────────────────────────────────────
{
  const tools = readFileSync("src-tauri/src/mcp/tools_tables.rs", "utf8");
  for (const op of ["sort-rows", "rename-subcolumn", "set-integer-column", "set-row-titles-hidden"]) {
    ok(tools.includes(`"${op}"`), `Rust OPS list carries ${op}`);
  }
  ok(tools.includes('name = "titer_check_table_compatibility"'), "compat tool registered");
  ok(tools.includes("read_only_hint = true"), "compat tool is read-only");
  const settings = readFileSync("src-tauri/src/mcp/settings.rs", "utf8");
  ok(settings.includes('"titer_check_table_compatibility"'), "compat tool assigned to a group");
  const args = readFileSync("src-tauri/src/mcp/args.rs", "utf8");
  ok(args.includes("pub struct CheckTableCompatibilityArgs"), "compat args struct exists");
  ok(args.includes("pub direction: Option<String>"), "sort direction arg exists");
  const readers = readFileSync("src-tauri/src/mcp/readers.rs", "utf8");
  ok(readers.includes('"integer_only"'), "summary reader reports integer_only");
  ok(readers.includes('"row_titles_hidden"'), "summary reader reports row_titles_hidden");
  console.log("ok - Rust registration pins");
}

console.log("plane5 tables-mcp: all pins pass");
// No webR is booted by this pin; exit explicitly so a stray worker/handles
// from imported modules can never hang the lane runner.
process.exit(0);
