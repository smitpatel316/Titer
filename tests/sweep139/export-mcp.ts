/// <reference types="node" />
// Sweep 139 lane pins (export-mcp): window 98bc6fce..e2fc5b48.
// Run: node --import tsx tests/sweep139/export-mcp.ts
// Pins unrun at lane time — full gate owed at drain.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  planExportAllData,
  runExportAllDataBatch,
  sheetName,
  type ExportAllDataState,
} from "../../src/store/mcp-export";
import { executeUpdateGraph } from "../../src/store/mcp-graphs";
import type { ProjectNode, TableData } from "../../src/store/types";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

const table = (
  id: string,
  name: string,
  data: TableData = { columns: ["Title", "A"], rows: [["r", "1"]] },
): ProjectNode => ({
  id,
  type: "table",
  name,
  tableType: "column",
  parentId: null,
  data,
});
const stateOf = (...nodes: ProjectNode[]): ExportAllDataState => ({
  nodes: Object.fromEntries(nodes.map((n) => [n.id, n])),
  rootOrder: nodes.map((n) => n.id),
  childOrder: Object.fromEntries(nodes.map((n) => [n.id, []])),
});

// ── The batch folder is created before writing ─────────────────────────
// The dialogs default to a `<project-stem> Exports` folder that may not
// exist yet, and write_file does not create parents: the first bulk
// export into the default folder failed every write.
await test("bulk batch ensures its folder before the first write", async () => {
  const calls: string[] = [];
  const io = {
    ensureDir: async (folder: string) => {
      calls.push(`ensure:${folder}`);
    },
    writeFile: async (path: string) => {
      calls.push(`write:${path}`);
    },
  };
  const out = await runExportAllDataBatch(
    stateOf(table("t1", "Dose")),
    { folder: "/out/Proj Exports", format: "csv" },
    { io },
  );
  assert.equal(out.exported_count, 1);
  assert.deepEqual(calls, ["ensure:/out/Proj Exports", "write:/out/Proj Exports/Dose.csv"]);
});

await test("a folder that cannot be created is one loud error, no writes", async () => {
  let writes = 0;
  const io = {
    ensureDir: async () => {
      throw new Error("permission denied (simulated)");
    },
    writeFile: async () => {
      writes++;
    },
  };
  await assert.rejects(
    runExportAllDataBatch(stateOf(table("t1", "Dose")), { folder: "/out", format: "csv" }, { io }),
    /Couldn't create the export folder “\/out”: permission denied/,
  );
  assert.equal(writes, 0);
});

await test("create_export_dir is wired native → shell → mock", () => {
  assert.ok(read("src/native.ts").includes('invoke<void>("create_export_dir", { path })'));
  assert.ok(read("src-tauri/src/file_io.rs").includes("pub(crate) async fn create_export_dir"));
  assert.ok(read("src-tauri/src/main.rs").includes("create_export_dir,"));
  assert.ok(read("tests/ui/tauri-internals-mock.ts").includes('case "create_export_dir":'));
});

// ── Root folder, combined-write failure ────────────────────────────────
await test("the filesystem root is a folder the user can name", async () => {
  const writes: string[] = [];
  const io = {
    writeFile: async (path: string) => {
      writes.push(path);
    },
  };
  const out = await runExportAllDataBatch(stateOf(table("t1", "Dose")), { folder: "///", format: "csv" }, { io });
  assert.equal(out.folder, "/");
  assert.deepEqual(writes, ["/Dose.csv"]);
  await assert.rejects(
    runExportAllDataBatch(stateOf(table("t1", "Dose")), { folder: "  ", format: "csv" }, { io }),
    /needs a folder/,
  );
});

await test("a workbook write that fails lists every included table, keeps the skips", async () => {
  const io = {
    writeFile: async () => {
      throw new Error("disk full (simulated)");
    },
  };
  const big = table("t2", "Bigcell", { columns: ["Title", "A"], rows: [["r", "x".repeat(32_768)]] });
  const out = await runExportAllDataBatch(stateOf(table("t1", "Dose"), big), { folder: "/out", format: "xlsx" }, { io });
  assert.equal(out.exported_count, 0);
  assert.equal(out.combined_path, undefined);
  assert.equal(out.failed_count, 1);
  assert.equal(out.failed[0]?.name, "Dose");
  assert.match(out.failed[0]?.error ?? "", /disk full/);
  assert.equal(out.skipped_count, 1);
  assert.equal(out.skipped[0]?.name, "Bigcell");
});

// ── Sheet names Excel accepts ──────────────────────────────────────────
await test("sheetName refuses Excel's reserved and apostrophe-edged names", () => {
  assert.equal(sheetName("History"), "History_");
  assert.equal(sheetName("history"), "history_");
  assert.equal(sheetName("'History'"), "History_");
  assert.equal(sheetName("'Dose'"), "Dose");
  assert.equal(sheetName("O'Brien"), "O'Brien");
  assert.equal(sheetName("'''"), "Table");
  // The 31-unit cut landing on an apostrophe must not leave it at the end.
  assert.equal(sheetName(`${"A".repeat(30)}'bc`), "A".repeat(30));
  const plan = planExportAllData(stateOf(table("t1", "History"), table("t2", "History_")), { format: "xlsx" });
  assert.deepEqual(
    plan.items.map((i) => i.sheetName),
    ["History_", "History_ (2)"],
  );
});

// ── File names a real filesystem accepts ───────────────────────────────
await test("bulk file stems dodge Windows device names and the byte limit", () => {
  const plan = planExportAllData(
    stateOf(table("t1", "CON"), table("t2", "aux.txt"), table("t3", "COM1"), table("t4", "_CON")),
    { format: "csv" },
  );
  assert.deepEqual(
    plan.items.map((i) => i.fileName),
    ["_CON.csv", "_aux.txt.csv", "_COM1.csv", "_CON (2).csv"],
  );
  const combined = planExportAllData(stateOf(table("t1", "Dose")), { format: "xlsx", combinedFileName: "NUL" });
  assert.equal(combined.combinedFileName, "_NUL.xlsx");
  // 200 CJK characters sanitize to a 600-byte stem; the plan cuts it to a
  // component a macOS/Linux filesystem accepts, without splitting a pair.
  const long = planExportAllData(stateOf(table("t1", "表".repeat(200)), table("t2", "🧪".repeat(120))), {
    format: "csv",
  });
  for (const item of long.items) {
    assert.ok(new TextEncoder().encode(item.fileName).length <= 255, item.fileName);
    const stem = item.fileName.replace(/\.[^.]+$/, "");
    assert.ok(
      ![...stem].some((ch) => ch.length === 1 && /[\ud800-\udfff]/.test(ch)),
      "no split surrogate pair",
    );
  }
});

// ── Dialog: changing an option clears the stale outcome ────────────────
await test("export-all-data dialog clears done on every option change", () => {
  const src = read("src/components/export-all-data-dialog.tsx");
  for (const setter of ["setExcludedValues(v);", "setDecimalSeparator(v);", "setIncludeColumnTitles(v);"]) {
    const at = src.indexOf(setter);
    assert.ok(at >= 0, setter);
    assert.ok(src.slice(at, at + 80).includes("setDone(null);"), `${setter} clears the stale outcome`);
  }
  // An all-skipped workbook still reports tables, not files.
  assert.ok(src.includes('done.format === "xlsx"'), "done wording keys on the format, not combined_path");
});

// ── MCP refLines validation ────────────────────────────────────────────
const graphState = {
  nodes: {
    t1: table("t1", "Dose"),
    g1: { id: "g1", type: "graph", name: "Graph", parentId: "t1", graphType: "grouped-scatter" } as ProjectNode,
  },
  rootOrder: ["t1"],
  childOrder: { t1: ["g1"], g1: [] },
};
const updateWith = (options: unknown) => {
  let updated: unknown;
  const job = {
    job_id: "j1",
    project_id: "p1",
    action: "update-graph",
    args: { graph_id: "g1", options },
    status: "queued",
  };
  executeUpdateGraph(job as never, {
    getState: () => graphState as never,
    updateGraph: (_id: string, merged: unknown) => {
      updated = merged;
    },
  });
  return updated as { refLines?: unknown[] };
};

await test("MCP refLines: cap, unknown fields, colour, band field discipline", () => {
  assert.equal(updateWith({ refLines: [{ value: 1, band: { kind: "plusminus", amount: 0.5 } }] }).refLines?.length, 1);
  assert.throws(
    () => updateWith({ refLines: Array.from({ length: 11 }, (_, i) => ({ value: i })) }),
    /at most 10/,
  );
  assert.throws(() => updateWith({ refLines: [{ value: 1, colour: "#ff0000" }] }), /unknown refLines field “colour”/);
  assert.throws(() => updateWith({ refLines: [{ value: 1, color: "red" }] }), /#rrggbb/);
  assert.throws(
    () => updateWith({ refLines: [{ value: 1, band: { kind: "sd", group: "A", opacityy: 0.5 } }] }),
    /unknown band field “opacityy”/,
  );
  assert.throws(
    () => updateWith({ refLines: [{ value: 1, band: { kind: "plusminus", amount: 1, group: "A" } }] }),
    /does not apply to a “plusminus” band/,
  );
  assert.throws(
    () => updateWith({ refLines: [{ value: 1, band: { kind: "sd", group: "A", amount: 1 } }] }),
    /does not apply to a “sd” band/,
  );
});

console.log(`\nsweep139/export-mcp: ${passed} passed`);
