// Migrated core cases (seq 932, Round 27 Lane E): the e2e/mcp
// suite.py import / round-trip / negative-control pins, driven
// headless through the production import-prism / save-project jobs
// on the mocked bridge (mock FS seeded with the public corpus files
// from tests/testdata/). Snapshot/compare mirrors
// suite.snapshot_tables + compare_snapshots over store state.
// Already migrated before this lane (not duplicated here):
// negative_control_truncated + invalid_file_rejects (shape) via
// headless-project.spec.ts; tools_list via the cargo tool-count
// pins (112). state_q77_cli_arg stays native (see inventory pin).
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { expect, test } from "./fixtures";
import { e2e } from "./headless-helpers";
import {
  compareSnapshots,
  openHeadlessNumeric,
  snapshotTables,
  type Outcome,
} from "../plane27/headless-harness";

test.beforeEach(async ({ page }) => {
  await openHeadlessNumeric(page);
});


// suite.py DEMO_TABLES: exact (name, type, rows) multiset (two "Data 6").
const DEMO_TABLES = [
  ["Data - missing columns", "xy", 10],
  ["Data 6", "xy", 10],
  ["Data 6", "xy", 10],
  ["Grouped: Entering replicate data", "grouped", 5],
  ["Survival: Two groups", "survival", 17],
  ["XY: Entering mean with error values", "xy", 6],
  ["XY: Entering replicate data", "xy", 6],
  ["Y CV", "xy", 6],
  ["Y CVN", "xy", 6],
  ["Y SD", "xy", 6],
  ["Y SE", "xy", 6],
  ["Y SEN", "xy", 6],
  ["Y error", "xy", 6],
  ["Y high low", "xy", 6],
].sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])));


function seedDemo(): number[] {
  return Array.from(readFileSync("tests/testdata/prism/prism2R-demo_dataset.prism"));
}
function seedSurvival(): number[] {
  return Array.from(readFileSync("tests/testdata/survival.pzfx"));
}

test("import_prism_demo: 14-table multiset exact (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/prism2R-demo_dataset.prism", bytes);
    const imp = (await app.job("import-prism", { path: "/mock/home/prism2R-demo_dataset.prism" })) as { imported_tables: string[] };
    const snap = (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>)
      .filter((n: { type: string }) => n.type === "table")
      .map((n) => [n.name, n.tableType ?? "", (n.data?.rows ?? []).length])
      .sort((a: unknown[], b: unknown[]) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])));
    return { imported: imp.imported_tables.length, snap, names: (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>).filter((n: { type: string }) => n.type === "table").map((n: { name: string }) => n.name) };
  }, seedDemo());
  expect(got.imported).toBeGreaterThan(0);
  expect(got.snap).toEqual(DEMO_TABLES);
});

test("import_pzfx_survival: one 'Three groups' survival table (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const tables = (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>).filter((n: { type: string }) => n.type === "table") as Array<{ name: string; tableType: string; data?: { rows?: unknown[] } }>;
    return tables.map((t) => ({ name: t.name, type: t.tableType, rows: (t.data?.rows ?? []).length }));
  }, seedSurvival());
  expect(got).toHaveLength(1);
  expect(got[0].name).toBe("Three groups");
  expect(got[0].type).toBe("survival");
});

test("logrank_pin: chi-square 4.844 df 2 p 0.08876 on survival.pzfx (seq932)", async ({ page }) => {
  const outcome = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const table = (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>).find((n: { type: string; name: string }) => n.type === "table" && n.name === "Three groups") as { id: string };
    const created = (await app.job("create-analysis", {
      table_id: table.id,
      analysis_type: "survival",
      params: { curveTest: "logrank", correction: "holm" },
    })) as { analysis_id: string };
    return app.job("run-analysis", { analysis_id: created.analysis_id });
  }, seedSurvival()) as Outcome;
  expect(outcome.error).toBeUndefined();
  const stats = Object.fromEntries((outcome.stats ?? []).map((s) => [s.label, s.value]));
  expect(Math.abs(Number(stats["Chi-square"]) - 4.844)).toBeLessThanOrEqual(0.01);
  expect(stats["df"]).toBe(2);
  expect(Math.abs(Number(stats["P value"]) - 0.08876)).toBeLessThanOrEqual(0.001);
});

test("roundtrip_hlx_demo: import, save .hlx, reopen cell-identical (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/prism2R-demo_dataset.prism", bytes);
    await app.job("import-prism", { path: "/mock/home/prism2R-demo_dataset.prism" });
    const before = app.state();
    const saved = (await app.job("save-project", { path: "/mock/home/demo.hlx", format: "hlx" })) as { file_path: string };
    const text = app.mock.getFile("/mock/home/demo.hlx") ?? "";
    await app.openHlx("/mock/home/demo.hlx");
    return { before, after: app.state(), savedPath: saved.file_path, size: text.length };
  }, seedDemo());
  expect(got.size).toBeGreaterThan(0);
  const cmp = compareSnapshots(snapshotTables(got.before), snapshotTables(got.after));
  expect(cmp.ok, cmp.detail).toBe(true);
  expect(snapshotTables(got.after)).toHaveLength(14);
});

test("roundtrip_prism_survival: .prism export markers + reopen identical (seq932)", async ({ page }) => {
  const phase1 = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const before = app.state();
    await app.job("save-project", { path: "/mock/home/survival.prism", format: "prism" });
    const zipBytes = await app.fileBytes("/mock/home/survival.prism");
    app.reset();
    await app.job("import-prism", { path: "/mock/home/survival.prism" });
    return { before, after: app.state(), zipBytes };
  }, seedSurvival());
  const zip = await JSZip.loadAsync(new Uint8Array(phase1.zipBytes));
  const sheets = Object.keys(zip.files).filter((n) => n.startsWith("data/sheets/") && n.endsWith("/sheet.json"));
  expect(sheets.length).toBeGreaterThan(0);
  for (const name of sheets) {
    const doc = JSON.parse(await zip.files[name].async("string")) as { table?: { "@class"?: string } };
    expect(["DataTable", "XYDataTable"]).toContain(doc.table?.["@class"]);
  }
  const cmp = compareSnapshots(snapshotTables(phase1.before), snapshotTables(phase1.after));
  expect(cmp.ok, cmp.detail).toBe(true);
});

test("roundtrip_pzfx_survival: .pzfx Template marker + reopen identical (seq932)", async ({ page }) => {
  const phase1 = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const before = app.state();
    // Sweep 138: export to a DIFFERENT path than the seeded input —
    // saving over survival.pzfx let a no-op save pass on the original
    // bytes (Template marker + reopen both read the input file).
    await app.job("save-project", { path: "/mock/home/survival-export.pzfx", format: "pzfx" });
    const xml = app.mock.getFile("/mock/home/survival-export.pzfx") ?? "";
    app.reset();
    await app.job("import-prism", { path: "/mock/home/survival-export.pzfx" });
    return { before, after: app.state(), xml };
  }, seedSurvival());
  const el = '<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes"></Template>';
  expect(phase1.xml).toContain(el);
  expect(phase1.xml.match(/<Template[\s>]/g)).toHaveLength(1);
  const cmp = compareSnapshots(snapshotTables(phase1.before), snapshotTables(phase1.after));
  expect(cmp.ok, cmp.detail).toBe(true);
});

test("negative_control_mutated_pzfx: one-cell mutation visible + flagged (seq932)", async ({ page }) => {
  const phase1 = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const before = app.state();
    await app.job("save-project", { path: "/mock/home/survival-export.pzfx", format: "pzfx" });
    const xml = app.mock.getFile("/mock/home/survival-export.pzfx") ?? "";
    const table = (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>).find((n: { type: string }) => n.type === "table") as { data: { rows: unknown[][] } };
    const numbers = table.data.rows.flatMap((r) => r.flatMap((c) => (typeof c === "string" && c.trim() !== "" && !Number.isNaN(Number(c)) ? [Number(c)] : [])));
    return { before, xml, numbers };
  }, seedSurvival());
  // suite.py matching: by VALUE, a summary float occurring exactly once.
  const numRe = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const matches = [...phase1.xml.matchAll(numRe)];
  const xmlNumbers = matches.map((m) => Number(m[0]));
  const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  const cands = [...new Set(phase1.numbers)];
  let chosen: { value: number; index: number } | null = null;
  for (const v of cands) {
    const hits = xmlNumbers.flatMap((fv, i) => (close(fv, v) ? [i] : []));
    if (hits.length === 1) { chosen = { value: v, index: hits[0] }; break; }
  }
  if (!chosen) {
    for (const v of cands) {
      const hits = xmlNumbers.flatMap((fv, i) => (close(fv, v) ? [i] : []));
      if (hits.length > 0) { chosen = { value: v, index: hits[0] }; break; }
    }
  }
  expect(chosen, "a cell value locatable in the exported XML").not.toBeNull();
  const oldVal = chosen!.value;
  const newVal = oldVal + 1;
  const m = matches[chosen!.index];
  const mutated = phase1.xml.slice(0, m.index) + String(newVal) + phase1.xml.slice(m.index + m[0].length);
  const phase2 = await e2e(page, async (app, xml2) => {
    app.mock.setFile("/mock/home/survival-mutated.pzfx", xml2);
    app.reset();
    await app.job("import-prism", { path: "/mock/home/survival-mutated.pzfx" });
    const table = (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>).find((n: { type: string }) => n.type === "table") as { data: { rows: unknown[][] } };
    const numbers = table.data.rows.flatMap((r) => r.flatMap((c) => (typeof c === "string" && c.trim() !== "" && !Number.isNaN(Number(c)) ? [Number(c)] : [])));
    return { after: app.state(), numbers };
  }, mutated);
  const cmp = compareSnapshots(snapshotTables(phase1.before), snapshotTables(phase2.after));
  expect(cmp.ok, "comparator must flag the mutation (no rubber stamp)").toBe(false);
  expect(phase2.numbers.some((n) => close(n, newVal)), `mutated value ${newVal} visible on reimport`).toBe(true);
});

test("invalid_file_rejects: text .prism and 200-byte truncated .prism reject (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, truncBytes) => {
    app.mock.setFile("/mock/home/not-a-prism.prism", "this is not a Prism file\n");
    app.mock.setFileBytes("/mock/home/demo-truncated.prism", truncBytes);
    const attempts: string[] = [];
    for (const path of ["/mock/home/not-a-prism.prism", "/mock/home/demo-truncated.prism"]) {
      try {
        await app.job("import-prism", { path });
        attempts.push(`${path}: IMPORTED WITHOUT ERROR`);
      } catch {
        attempts.push(`${path}: rejected`);
      }
      app.reset();
    }
    return attempts;
  }, seedDemo().slice(0, 200));
  expect(got).toEqual(["/mock/home/not-a-prism.prism: rejected", "/mock/home/demo-truncated.prism: rejected"]);
});
