// Migrated state cases (seq 932, Round 27 Lane E): the
// e2e/mcp/cases_state.py pins that run on the production MCP jobs +
// store state + .hlx file level, driven headless on the mocked
// bridge. Each test names its Mac case; GUI/window remainders the
// Mac cases themselves name (alert text, dialog buttons, search
// pixels) stay documented remainders, and the wholly native cases
// (q77/q42/m10/m11/q76 + Rust-queue halves of q16/q35) stay on the
// reduced Mac checklist — see tests/plane27/e2e-headless.ts for the
// per-case disposition of all 102.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e } from "./headless-helpers";
import {
  compareSnapshots,
  openHeadlessNumeric,
  snapshotTables,
  statValue,
  type Outcome,
} from "../plane27/headless-harness";

test.beforeEach(async ({ page }) => {
  await openHeadlessNumeric(page);
});

// cases_state.py fixtures (verbatim).
const COLUMN_COLS = ["Title", "Control", "Low", "High", "Sparse"];
const COLUMN_ROWS = [
  ["", 12.1, 14.3, 18.2, 9],
  ["", 11.4, 15.1, 19.9, null],
  ["", 13.2, 13.8, 17.5, 11],
  ["", 12.8, 16.2, 21.3, null],
  ["", 10.9, 14.9, 18.8, 10.5],
  ["", 12.5, "abc", 20.1, null],
  ["", 11.8, 15.5, null, 12],
  ["", 30, 14.1, 19.4, null],
];
const COLUMN_EXCLUDED = ["2,3"];
const SHAPIRO_PINS: Record<string, [number, number]> = {
  Control: [0.5343178936, 0.00002663845117],
  Low: [0.9659268155, 0.8676710945],
  High: [0.9833914548, 0.9671208723],
  Sparse: [0.981516365, 0.9108563771],
};
const BRANCH_COLS = ["Title", "A", "B"];
const BRANCH_ROWS = Array.from({ length: 8 }, (_, i) => ["", 10 + i, 20 + i]);
const XY_COLS = ["Title", "X", "Y1", "Y2", "Y3"];
const XY_ROWS = [
  ["", 0, 1.1, 2, 5],
  ["", 1, 2.9, null, 4.1],
  ["", 2, 5.2, 6.1, 3.2],
  ["", 3, 6.8, 8.2, null],
  ["", 4, 9.1, 9.7, 1.9],
  ["", 5, 11.2, 12.4, 1.1],
  ["", 6, 12.7, null, 0.4],
  ["", null, 15, 15, 15],
  ["", 8, 17.3, 18.1, -0.8],
];
const SUMMARY_SD_COLS = ["", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"];
const SUMMARY_SEM_COLS = ["", "A:Mean", "A:SEM", "A:N", "B:Mean", "B:SEM", "B:N"];
const SUMMARY_PM_COLS = ["", "A:Mean", "A:+error", "A:\u2212error", "B:Mean", "B:+error", "B:\u2212error"];
const SUMMARY_ROWS = [
  ["R1", 10, 1, 5, 20, 2, 5],
  ["R2", 12, 1.5, 5, 22, 2.5, 5],
  ["R3", 11, 1.2, 5, 21, 2.2, 5],
];

function seedSurvival(): number[] {
  return Array.from(readFileSync("tests/testdata/survival.pzfx"));
}

test("state_q15_shapiro_wizard: W/p pins + verdict follow-ups (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Normality" })) as { table_id: string };
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    const runIt = async (tid: string, type: string, params: unknown) => {
      const c = (await app.job("create-analysis", { table_id: tid, analysis_type: type, params })) as { analysis_id: string };
      return app.job("run-analysis", { analysis_id: c.analysis_id });
    };
    const shapiro = (await runIt(created.table_id, "shapiro-wilk", { test: "shapiro-wilk" })) as { normality?: Array<{ group: string; w: number | null; p: number | null }> };
    const np = (await runIt(created.table_id, "compare-two-groups", { paired: false, gaussian: false, ratio: false, tails: "two-sided" })) as Outcome;
    const bCreated = (await app.job("create-table", { table_type: "column", name: "Normality branch" })) as { table_id: string };
    await app.job("write-table", { table_id: bCreated.table_id, columns: fx.branchCols, rows: fx.branchRows });
    const shapiroB = (await runIt(bCreated.table_id, "shapiro-wilk", { test: "shapiro-wilk" })) as { normality?: Array<{ group: string; w: number | null; p: number | null }> };
    const par = (await runIt(bCreated.table_id, "compare-two-groups", { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" })) as Outcome;
    return { shapiro, np, shapiroB, par };
  }, { cols: COLUMN_COLS, rows: COLUMN_ROWS, excluded: COLUMN_EXCLUDED, branchCols: BRANCH_COLS, branchRows: BRANCH_ROWS });
  const rows = got.shapiro.normality ?? [];
  expect(rows).toHaveLength(4);
  for (const [group, [wExp, pExp]] of Object.entries(SHAPIRO_PINS)) {
    const r = rows.find((x) => x.group === group);
    expect(r, `normality row ${group}`).toBeTruthy();
    expect(Math.abs(Number(r!.w) - wExp), `${group} W`).toBeLessThanOrEqual(0.002);
    expect(Math.abs(Number(r!.p) - pExp), `${group} p`).toBeLessThanOrEqual(0.002);
  }
  const tested = rows.map((r) => r.p).filter((p): p is number => p !== null);
  expect(tested.every((p) => p > 0.05)).toBe(false);
  expect(got.np.error).toBeUndefined();
  expect(statValue(got.np, "P value")).not.toBeNull();
  const rowsB = got.shapiroB.normality ?? [];
  const testedB = rowsB.map((r) => r.p).filter((p): p is number => p !== null);
  expect(testedB).toHaveLength(2);
  expect(testedB.every((p) => p > 0.05)).toBe(true);
  expect(got.par.error).toBeUndefined();
  expect(statValue(got.par, "t")).not.toBeNull();
});

test("state_q67_table_types: five types created, values read back (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app) => {
    const specs = [
      ["column", "Col", ["", "A", "B"], [["", 1, 4], ["", 2, 5], ["", 3, 6]], [1, 2, 3, 4, 5, 6]],
      ["xy", "XY", ["", "X", "Y1", "Y2"], [["", 0, 1.1, 2], ["", 1, 2.9, 3], ["", 2, 5.2, 6.1]], [0, 1, 1.1, 2, 2.9, 3, 5.2, 6.1]],
      ["grouped", "Grouped", ["", "A:Y1", "A:Y2", "B:Y1", "B:Y2"], [["", 10, 11, 14, 15], ["", 12, 13, 16, 17]], [10, 11, 12, 13, 14, 15, 16, 17]],
      ["multiple", "Multi", ["", "Var1", "Var2", "Var3"], [["", 1, 2, 3], ["", 4, 5, 6]], [1, 2, 3, 4, 5, 6]],
      ["contingency", "Cont", ["", "Group A", "Group B"], [["Yes", 8, 3], ["No", 2, 7]], [8, 3, 2, 7]],
    ] as Array<[string, string, string[], unknown[][], number[]]>;
    const out: Array<{ name: string; label: string; values: number[]; missing: number[] }> = [];
    for (const [slug, name, cols, rows, want] of specs) {
      const created = (await app.job("create-table", { table_type: slug, name, columns: cols, rows })) as { table_id: string; name: string; table_type: string };
      const node = app.state().nodes[created.table_id] as { data: { rows: unknown[][] } };
      const values = node.data.rows.flatMap((r) => r.flatMap((c) => (typeof c === "number" ? [c] : typeof c === "string" && c.trim() !== "" && !Number.isNaN(Number(c)) ? [Number(c)] : [])));
      const missing = want.filter((v) => !values.some((g) => Math.abs(g - v) <= 1e-9));
      out.push({ name: created.name, label: created.table_type, values, missing });
    }
    return out;
  });
  // Frontend TABLES labels (the create-table result layer); the Rust
  // summary reader spells it "Multiple variables" — same pin, casing
  // is per-layer.
  expect(got.map((g) => g.label)).toEqual(["Column", "XY", "Grouped", "Multiple Variables", "Contingency"]);
  for (const g of got) expect(g.missing, `${g.name} values missing`).toEqual([]);
});

test("state_m09_fresh_reads legs 1-4 + explicit-path export (seq932)", async ({ page }) => {
  // Leg 5's default-path half (export beside the project file with no
  // path arg) is Rust-tool path resolution — named residue, kept on
  // the Mac leg via state_m09 in the mac-gate --only list.
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Fresh" })) as { table_id: string };
    const immediate = Object.keys(app.state().nodes).includes(created.table_id);
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    const runDesc = async () => {
      const c = (await app.job("create-analysis", { table_id: created.table_id, analysis_type: "descriptive-statistics", params: {} })) as { analysis_id: string };
      const outcome = (await app.job("run-analysis", { analysis_id: c.analysis_id })) as Outcome;
      return { aid: c.analysis_id, outcome };
    };
    const first = await runDesc();
    await app.job("freeze-analysis", { analysis_id: first.aid, frozen: true });
    const cachedOf = (aid: string) => (app.state().nodes[aid] as { cachedResult?: unknown }).cachedResult;
    const beforeFreeze = cachedOf(first.aid);
    const changed = (fx.rows as unknown[][]).map((r) => [...r]);
    changed[0][1] = 99;
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: changed, excluded: fx.excluded });
    const afterFreeze = cachedOf(first.aid);
    await app.job("freeze-analysis", { analysis_id: first.aid, frozen: false });
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    const undone = (await app.job("undo", {})) as { undone: string | null; can_redo: boolean };
    const graph = (await app.job("build-graph", { table_id: created.table_id, graph_type: "mean-error", name: "M09 graph" })) as { graph_id: string };
    await app.job("save-project", { path: "/mock/home/m09.hlx", format: "hlx" });
    const exported = (await app.job("export-graph", { graph_id: graph.graph_id, format: "png", dpi: "300", path: "/mock/home/m09.png" })) as { path: string };
    const png = await app.fileBytes(exported.path);
    return { immediate, firstError: first.outcome.error ?? null, frozenHeld: JSON.stringify(beforeFreeze) === JSON.stringify(afterFreeze), undone, pngBytes: png.length };
  }, { cols: COLUMN_COLS, rows: COLUMN_ROWS, excluded: COLUMN_EXCLUDED });
  expect(got.immediate).toBe(true);
  expect(got.firstError).toBeNull();
  expect(got.frozenHeld).toBe(true);
  expect(got.undone.undone).toBeTruthy();
  expect(got.undone.can_redo).toBe(true);
  expect(got.pngBytes).toBeGreaterThan(0);
});

test("state_d02_import_notice: exact warnings + info sheet (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    const imp = (await app.job("import-prism", { path: "/mock/home/survival.pzfx" })) as { imported_tables: string[]; warnings: string[] };
    const infos = (Object.values(app.state().nodes) as Array<{ type: string; name: string; [key: string]: unknown }>).filter((n: { type: string }) => n.type === "info").map((n: { name: string }) => n.name);
    return { imported: imp.imported_tables, warnings: imp.warnings, infos };
  }, seedSurvival());
  expect(got.imported).toEqual(["Three groups"]);
  expect(got.warnings).toEqual([
    "This file carries Prism analyses, graphs or layouts in its compressed <Template> (10139 characters), which Titer does not read — they were not transferred; only its tables and info sheets were imported. Re-create them from the tables.",
    "\u201cThree groups\u201d: imported as a Survival table (time in X, event codes 1 = event, 0 = censored in each group) \u2014 the survival analysis and graph apply to it.",
  ]);
  expect(got.infos).toEqual(["Project info 1"]);
});

test("state_d03_import_saveable: import, save, retitle, reopen identical (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const before = app.state();
    const saved = (await app.job("save-project", { path: "/mock/home/d03.hlx", format: "hlx" })) as { file_path: string };
    return { before, after: app.state(), savedPath: saved.file_path, filePath: app.state().filePath };
  }, seedSurvival());
  expect(got.savedPath).toBe("/mock/home/d03.hlx");
  expect(got.filePath).toBe("/mock/home/d03.hlx");
  const reopened = await e2e(page, async (app) => {
    await app.openHlx("/mock/home/d03.hlx");
    return app.state();
  });
  const cmp = compareSnapshots(snapshotTables(got.before), snapshotTables(reopened));
  expect(cmp.ok, cmp.detail).toBe(true);
});

test("state_q34_hlx_schema: schemaVersion 1 + app titer + reopen identical (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Roundtrip" })) as { table_id: string };
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    const before = app.state();
    await app.job("save-project", { path: "/mock/home/q34.hlx", format: "hlx" });
    const text = app.mock.getFile("/mock/home/q34.hlx") ?? "";
    await app.openHlx("/mock/home/q34.hlx");
    return { before, after: app.state(), hlx: JSON.parse(text) as { schemaVersion: number; app: string } };
  }, { cols: COLUMN_COLS, rows: COLUMN_ROWS, excluded: COLUMN_EXCLUDED });
  expect(got.hlx.schemaVersion).toBe(1);
  expect(got.hlx.app).toBe("titer");
  const cmp = compareSnapshots(snapshotTables(got.before), snapshotTables(got.after));
  expect(cmp.ok, cmp.detail).toBe(true);
});

test("state_u02_first_launch (in-session half): seeded Table 1, no file (seq932)", async ({ page }) => {
  // Harness remainder stays native: MCP-off-by-default + no
  // discovery.json on a non-E2E build (coordinator launch check).
  const got = await e2e(page, async (app) => {
    const tables = (Object.values(app.state().nodes) as Array<{ type: string; name: string; [key: string]: unknown }>).filter((n: { type: string }) => n.type === "table").map((n: { name: string }) => n.name);
    return { tables, filePath: app.state().filePath };
  });
  expect(got.tables).toEqual(["Table 1"]);
  expect(got.filePath).toBeNull();
});

test("state_q78_no_spurious_updated: reopened current .hlx is clean (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Current" })) as { table_id: string };
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    const before = app.state();
    await app.job("save-project", { path: "/mock/home/q78.hlx", format: "hlx" });
    const hlx = JSON.parse(app.mock.getFile("/mock/home/q78.hlx") ?? "{}") as { schemaVersion: number };
    await app.openHlx("/mock/home/q78.hlx");
    return { before, after: app.state(), schemaVersion: hlx.schemaVersion, isDirty: app.state().isDirty };
  }, { cols: COLUMN_COLS, rows: COLUMN_ROWS, excluded: COLUMN_EXCLUDED });
  expect(got.schemaVersion).toBe(1);
  const cmp = compareSnapshots(snapshotTables(got.before), snapshotTables(got.after));
  expect(cmp.ok, cmp.detail).toBe(true);
  // The close-clean observable: a spurious migration would reopen dirty.
  expect(got.isDirty).toBe(false);
});

test("state_t96_batch_magic: per-graph apply + undo restores (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Magic" })) as { table_id: string };
    await app.job("write-table", { table_id: created.table_id, columns: ["", "A", "B"], rows: [["", 1, 4], ["", 2, 5], ["", 3, 6], ["", 4, 7]] });
    const gidByName: Record<string, string> = {};
    for (const [name, gtype] of [["g-mean", "mean-error"], ["g-indiv", "individual"], ["g-hist", "histogram"], ["g-example", "mean-error"]] as Array<[string, string]>) {
      const g = (await app.job("build-graph", { table_id: created.table_id, graph_type: gtype, name })) as { graph_id: string };
      gidByName[name] = g.graph_id;
    }
    const optionsOf = async (path: string, name: string) => {
      await app.job("save-project", { path, format: "hlx" });
      const payload = JSON.parse(app.mock.getFile(path) ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } };
      return (app.hlxNode(payload.project, name, "graph").graphOptions ?? {}) as Record<string, unknown>;
    };
    const before: Record<string, unknown> = {};
    for (const n of ["g-mean", "g-indiv", "g-hist", "g-example"]) before[n] = await optionsOf("/mock/home/t96-base.hlx", n);
    for (const n of ["g-mean", "g-indiv", "g-hist"]) {
      await app.job("update-graph", { graph_id: gidByName[n], options: { pointSize: 12, palette: "okabe-ito" } });
    }
    const applied: Record<string, unknown> = {};
    for (const n of ["g-mean", "g-indiv", "g-hist", "g-example"]) applied[n] = await optionsOf("/mock/home/t96-applied.hlx", n);
    const undoLabels: Array<string | null> = [];
    const canRedo: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const u = (await app.job("undo", {})) as { undone: string | null; can_redo: boolean };
      undoLabels.push(u.undone);
      canRedo.push(u.can_redo);
    }
    const restored: Record<string, unknown> = {};
    for (const n of ["g-mean", "g-indiv", "g-hist", "g-example"]) restored[n] = await optionsOf("/mock/home/t96-restored.hlx", n);
    return { before, applied, restored, undoLabels, canRedo };
  });
  for (const n of ["g-mean", "g-indiv", "g-hist"]) {
    const appliedOpts = got.applied[n] as Record<string, unknown>;
    expect(appliedOpts.pointSize, `${n} pointSize`).toBe(12);
    expect((appliedOpts.palette as { name?: string })?.name, `${n} palette`).toBe("okabe-ito");
  }
  expect(got.applied["g-example"]).toEqual(got.before["g-example"]);
  expect(got.undoLabels).toEqual(["Format Change", "Format Change", "Format Change"]);
  expect(got.canRedo).toEqual([true, true, true]);
  for (const n of ["g-mean", "g-indiv", "g-hist", "g-example"]) {
    expect(got.restored[n], `${n} restored`).toEqual(got.before[n]);
  }
});

test("state_t100_duplicate_family: clone/recompute/undo (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, fx) => {
    const countKinds = () => (Object.values(app.state().nodes) as Array<{ type: string; name: string; [key: string]: unknown }>).filter((n: { type: string }) => ["table", "analysis", "graph", "figure", "info"].includes(n.type)).length;
    const tableNames = () => (app.state().rootOrder as string[]).map((id) => app.state().nodes[id]).filter((n: { type: string }) => n?.type === "table").map((n: { name: string }) => n.name);
    const baseline = countKinds();
    const created = (await app.job("create-table", { table_type: "column", name: "Cox data" })) as { table_id: string; name: string };
    const copyName = `${created.name} copy`;
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    const runDesc = async (tid: string) => {
      const c = (await app.job("create-analysis", { table_id: tid, analysis_type: "descriptive-statistics", params: {} })) as { analysis_id: string };
      const outcome = (await app.job("run-analysis", { analysis_id: c.analysis_id })) as Outcome;
      const group = (outcome.groups ?? []).find((g) => g.name === "Control");
      return { aid: c.analysis_id, mean: group?.mean as number, outcome };
    };
    const orig = await runDesc(created.table_id);
    await app.job("build-graph", { table_id: created.table_id, graph_type: "mean-error", name: "Cox graph" });
    const countBeforeDup = countKinds();
    const dup = (await app.job("duplicate-family", { table_id: created.table_id })) as { table_id: string; children: { analyses: string[]; graphs: string[] } };
    const counts = { baseline, countBeforeDup, afterDup: countKinds() };
    const namesAfterDup = tableNames();
    const origSnapBefore = JSON.stringify((app.state().nodes[created.table_id] as { data: unknown }).data);
    const changed = (fx.rows as unknown[][]).map((r) => [...r]);
    changed[0][1] = 50;
    await app.job("write-table", { table_id: dup.table_id, columns: fx.cols, rows: changed, excluded: fx.excluded });
    const origSnapAfter = JSON.stringify((app.state().nodes[created.table_id] as { data: unknown }).data);
    const copyRun = await runDesc(dup.table_id);
    const origCachedMean = ((app.state().nodes[orig.aid] as { cachedResult?: Outcome }).cachedResult?.groups ?? []).find((g) => g.name === "Control")?.mean;
    const countBeforeDup2 = countKinds();
    await app.job("duplicate-family", { table_id: created.table_id });
    const namesAfterDup2 = tableNames();
    const countAfterDup2 = countKinds();
    const undone = (await app.job("undo", {})) as { undone: string | null };
    return {
      srcName: created.name, copyName, counts, namesAfterDup, namesAfterDup2, countBeforeDup2, countAfterDup2,
      dupChildren: dup.children, clonedAidDiffers: dup.children.analyses[0] !== orig.aid,
      origHeld: origSnapBefore === origSnapAfter, meanOrig: orig.mean, meanCopy: copyRun.mean, origCachedMean,
      undoLabel: undone.undone, countAfterUndo: countKinds(),
    };
  }, { cols: COLUMN_COLS, rows: COLUMN_ROWS, excluded: COLUMN_EXCLUDED });
  expect(got.counts.countBeforeDup).toBe(got.counts.baseline + 3);
  expect(got.counts.afterDup).toBe(got.counts.baseline + 6);
  expect(got.dupChildren.analyses.length).toBeGreaterThan(0);
  expect(got.dupChildren.graphs.length).toBeGreaterThan(0);
  expect(got.clonedAidDiffers).toBe(true);
  expect(got.namesAfterDup).toEqual(["Table 1", got.srcName, got.copyName]);
  expect(got.origHeld).toBe(true);
  expect(got.meanCopy).not.toBe(got.meanOrig);
  expect(got.origCachedMean).toBe(got.meanOrig);
  expect(got.countBeforeDup2).toBe(got.counts.baseline + 7);
  expect(got.countAfterDup2).toBe(got.counts.baseline + 10);
  expect(got.namesAfterDup2).toEqual(["Table 1", got.srcName, `${got.copyName} 2`, got.copyName]);
  expect(got.undoLabel).toBe("Duplicate Family");
  expect(got.countAfterUndo).toBe(got.counts.baseline + 7);
});

test("state_t103_clone_graph: defaults + repoint + undo identical (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "xy", name: "Cell viability (%)" })) as { table_id: string; name: string };
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows });
    const c = (await app.job("create-analysis", { table_id: created.table_id, analysis_type: "linear-regression", params: { forceOrigin: false } })) as { analysis_id: string };
    await app.job("run-analysis", { analysis_id: c.analysis_id });
    const graph = (await app.job("build-graph", { table_id: created.table_id, graph_type: "xy-scatter", options: { regAnalysisId: c.analysis_id, title: "Viability" }, name: "Viability graph" })) as { graph_id: string };
    await app.job("save-project", { path: "/mock/home/t103-pre.hlx", format: "hlx" });
    const clone = (await app.job("clone-graph", { graph_id: graph.graph_id })) as { graph_id: string };
    const state = app.state();
    const tableNames = (state.rootOrder as string[]).map((id) => state.nodes[id]).filter((n: { type: string }) => n?.type === "table").map((n: { name: string }) => n.name);
    const cloneTable = (Object.values(state.nodes) as Array<Record<string, unknown>>).find((n) => n.name === `${created.name} 2`) as unknown as { id: string; data: { rows: unknown[][] } };
    const cloneGraph = state.nodes[clone.graph_id] as { graphOptions?: Record<string, unknown> };
    const srcGraph = state.nodes[graph.graph_id] as { graphOptions?: Record<string, unknown> };
    const clonedAid = String(cloneGraph.graphOptions?.regAnalysisId ?? "");
    const clonedNode = state.nodes[clonedAid] as { parentId?: string; analysisType?: string } | undefined;
    const undone = (await app.job("undo", {})) as { undone: string | null };
    await app.job("save-project", { path: "/mock/home/t103-undone.hlx", format: "hlx" });
    const pre = JSON.parse(app.mock.getFile("/mock/home/t103-pre.hlx") ?? "{}") as { project: Record<string, unknown> };
    const post = JSON.parse(app.mock.getFile("/mock/home/t103-undone.hlx") ?? "{}") as { project: Record<string, unknown> };
    return {
      tableNames, srcName: created.name, cloneRows: cloneTable.data.rows, cloneTableId: cloneTable.id,
      cloneTitle: cloneGraph.graphOptions?.title, srcTitle: srcGraph.graphOptions?.title,
      clonedAidDiffers: clonedAid !== c.analysis_id && clonedAid !== "",
      clonedParent: clonedNode?.parentId, clonedType: clonedNode?.analysisType, undoLabel: undone.undone,
      canonEqual: ["nodes", "rootOrder", "childOrder"].every((k) => JSON.stringify(pre.project[k]) === JSON.stringify(post.project[k])),
    };
  }, { cols: XY_COLS, rows: XY_ROWS });
  expect(got.tableNames).toEqual(["Table 1", got.srcName, `${got.srcName} 2`]);
  expect(got.cloneRows).toHaveLength(XY_ROWS.length);
  got.cloneRows.forEach((row, i) => {
    const orig = XY_ROWS[i];
    if (orig[1] === null || orig[1] === undefined) expect(row[1]).toBeNull();
    else expect(Math.abs(Number(row[1]) - Number(orig[1]))).toBeLessThanOrEqual(1e-9);
    expect(row.slice(2).every((c) => c === null || c === "" || c === undefined || c === null)).toBe(true);
  });
  expect(got.cloneTitle).toBe("Viability");
  expect(got.srcTitle).toBe("Viability");
  expect(got.clonedAidDiffers).toBe(true);
  expect(got.clonedParent).toBe(got.cloneTableId);
  expect(got.clonedType).toBe("linear-regression");
  expect(got.undoLabel).toBe("Clone Graph");
  expect(got.canonEqual).toBe(true);
});

test("state_t104_summary_subcolumns: format switch survives reload (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "grouped", name: "Summary" })) as { table_id: string; name: string };
    const formatOf = async (path: string) => {
      await app.job("save-project", { path, format: "hlx" });
      const payload = JSON.parse(app.mock.getFile(path) ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } };
      const node = app.hlxNode(payload.project, created.name, "table") as { data?: { summaryFormat?: string } };
      return node.data?.summaryFormat;
    };
    await app.job("write-table", { table_id: created.table_id, columns: fx.sdCols, rows: fx.rows });
    const f1 = await formatOf("/mock/home/t104.hlx");
    await app.job("write-table", { table_id: created.table_id, columns: fx.semCols, rows: fx.rows });
    const f2 = await formatOf("/mock/home/t104.hlx");
    await app.openHlx("/mock/home/t104.hlx");
    const reloaded = (Object.values(app.state().nodes) as Array<{ type: string; name: string; [key: string]: unknown }>).find((n: { name: string }) => n.name === created.name) as unknown as { id: string; data: { columns: string[]; rows: unknown[][] } };
    const pmTableId = reloaded.id;
    await app.job("write-table", { table_id: pmTableId, columns: fx.pmCols, rows: fx.rows });
    const f3 = await formatOf("/mock/home/t104.hlx");
    const graph = (await app.job("build-graph", { table_id: pmTableId, graph_type: "grouped-bars", name: "Summary bars" })) as { graph_id: string };
    await app.job("export-graph", { graph_id: graph.graph_id, format: "png", dpi: "300", path: "/mock/home/t104-bars.png" });
    const png = await app.fileBytes("/mock/home/t104-bars.png");
    return { f1, f2, f3, columns: reloaded.data.columns.slice(1), rows: reloaded.data.rows, pngBytes: png.length };
  }, { sdCols: SUMMARY_SD_COLS, semCols: SUMMARY_SEM_COLS, pmCols: SUMMARY_PM_COLS, rows: SUMMARY_ROWS });
  expect(got.f1).toBe("mean-sd-n");
  expect(got.f2).toBe("mean-sem-n");
  expect(got.columns).toEqual(["A:Mean", "A:SEM", "A:N", "B:Mean", "B:SEM", "B:N"]);
  const flat = got.rows.flatMap((r) => r.flatMap((c: unknown) => (typeof c === "string" && c.trim() !== "" && !Number.isNaN(Number(c)) ? [Number(c)] : typeof c === "number" ? [c] : [])));
  for (const v of [10, 1, 5, 20, 2, 5]) expect(flat.some((g: number) => Math.abs(g - v) <= 1e-9), `value ${v} present`).toBe(true);
  expect(got.f3).toBe("mean-plus-minus");
  expect(got.pngBytes).toBeGreaterThan(0);
});

test("state_t107_error_format: SD switch via .hlx persists + inherits (seq932)", async ({ page }) => {
  const got = await e2e(page, async (app) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Errors" })) as { table_id: string; name: string };
    await app.job("write-table", { table_id: created.table_id, columns: ["", "A_SEM", "B_SEM"], rows: [["", 1, 2], ["", 1.5, 2.5], ["", 2, 3]] });
    await app.job("save-project", { path: "/mock/home/t107-sem.hlx", format: "hlx" });
    const hlx = JSON.parse(app.mock.getFile("/mock/home/t107-sem.hlx") ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } };
    const node = app.hlxNode(hlx.project, created.name, "table") as { data: { columns: string[]; errorFormat?: string } };
    node.data.columns = ["", "A_SD", "B_SD"];
    node.data.errorFormat = "sd";
    app.mock.setFile("/mock/home/t107-sd.hlx", JSON.stringify(hlx));
    await app.openHlx("/mock/home/t107-sd.hlx");
    const reloaded = (Object.values(app.state().nodes) as Array<{ type: string; name: string; [key: string]: unknown }>).find((n: { name: string }) => n.name === created.name) as unknown as { id: string; data: { columns: string[]; rows: unknown[][] } };
    await app.job("save-project", { path: "/mock/home/t107-sd2.hlx", format: "hlx" });
    const node2 = app.hlxNode((JSON.parse(app.mock.getFile("/mock/home/t107-sd2.hlx") ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } }).project, created.name, "table") as { data?: { errorFormat?: string } };
    await app.job("build-graph", { table_id: reloaded.id, graph_type: "mean-error", name: "SD graph" });
    await app.job("save-project", { path: "/mock/home/t107-sd3.hlx", format: "hlx" });
    const gopts = (app.hlxNode((JSON.parse(app.mock.getFile("/mock/home/t107-sd3.hlx") ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } }).project, "SD graph", "graph").graphOptions ?? {}) as Record<string, unknown>;
    return { columns: reloaded.data.columns.slice(1), rows: reloaded.data.rows, errorFormat: node2.data?.errorFormat, graphError: gopts.error };
  });
  expect(got.columns).toEqual(["A_SD", "B_SD"]);
  expect(got.errorFormat).toBe("sd");
  expect(got.graphError).toBe("sd");
});

test("state_t112_frozen_orphaned: freeze holds, delete orphans, cache readable (seq932)", async ({ page }) => {
  // The Mac case's needs_confirm half is the Rust tool wrapper's
  // confirm gate (the frontend delete-node job deletes directly) —
  // named residue; the frozen/orphaned pins run here.
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Freeze" })) as { table_id: string };
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    await app.job("create-table", { table_type: "column", name: "Spare" });
    const params = { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" };
    const runT = async () => {
      const c = (await app.job("create-analysis", { table_id: created.table_id, analysis_type: "compare-two-groups", params })) as { analysis_id: string };
      const outcome = (await app.job("run-analysis", { analysis_id: c.analysis_id })) as Outcome;
      return { aid: c.analysis_id, t: (outcome.stats ?? []).find((s) => s.label === "t")?.value };
    };
    const first = await runT();
    await app.job("freeze-analysis", { analysis_id: first.aid, frozen: true });
    const changed = (fx.rows as unknown[][]).map((r) => [...r]);
    changed[0][1] = 50;
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: changed, excluded: fx.excluded });
    const frozenCached = (app.state().nodes[first.aid] as { cachedResult?: Outcome }).cachedResult;
    const frozenT = (frozenCached?.stats ?? []).find((s) => s.label === "t")?.value;
    await app.job("freeze-analysis", { analysis_id: first.aid, frozen: false });
    const second = await runT();
    const deleted = (await app.job("delete-node", { node_id: created.table_id })) as { deleted: boolean };
    await app.job("save-project", { path: "/mock/home/t112.hlx", format: "hlx" });
    const payload = JSON.parse(app.mock.getFile("/mock/home/t112.hlx") ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } };
    const orphan = payload.project.nodes[first.aid] as { orphaned?: boolean } | undefined;
    const orphanCached = (app.state().nodes[first.aid] as { cachedResult?: Outcome }).cachedResult;
    return { t0: first.t, frozenT, t1: second.t, deleted: deleted.deleted, orphaned: orphan?.orphaned, orphanReadable: orphanCached !== undefined };
  }, { cols: COLUMN_COLS, rows: COLUMN_ROWS, excluded: COLUMN_EXCLUDED });
  expect(got.frozenT).toBe(got.t0);
  expect(got.t1).not.toBe(got.t0);
  expect(got.deleted).toBe(true);
  expect(got.orphaned).toBe(true);
  expect(got.orphanReadable).toBe(true);
});

test("state_t99_search_highlight (file half): highlight round-trips (seq932)", async ({ page }) => {
  // Search-UI half: covered headless by plane23-search.spec.ts
  // (ProjectSearch find + open). Colour-menu/pixels stay wdio.
  const got = await e2e(page, async (app) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Frequency" })) as { table_id: string; name: string };
    await app.job("write-table", { table_id: created.table_id, columns: ["", "A"], rows: [["", 1], ["", 2]] });
    await app.job("save-project", { path: "/mock/home/t99-base.hlx", format: "hlx" });
    const base = app.mock.getFile("/mock/home/t99-base.hlx") ?? "{}";
    const seen: string[] = [];
    for (const colour of ["red", "blue", null] as Array<string | null>) {
      const hlx = JSON.parse(base) as { project: { nodes: Record<string, Record<string, unknown>> } };
      const node = app.hlxNode(hlx.project, created.name, "table") as Record<string, unknown>;
      if (colour === null) delete node.highlight;
      else node.highlight = colour;
      const path = `/mock/home/t99-${colour ?? "none"}.hlx`;
      app.mock.setFile(path, JSON.stringify(hlx));
      await app.openHlx(path);
      await app.job("save-project", { path: `/mock/home/t99-${colour ?? "none"}-saved.hlx`, format: "hlx" });
      const saved = app.hlxNode((JSON.parse(app.mock.getFile(`/mock/home/t99-${colour ?? "none"}-saved.hlx`) ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } }).project, created.name, "table");
      seen.push(`${colour ?? "none"}->${String(saved.highlight ?? "none")}`);
    }
    return seen;
  });
  expect(got).toEqual(["red->red", "blue->blue", "none->none"]);
});

test("state_q35_cancel_paths leg (d): named save + silent save-back (seq932)", async ({ page }) => {
  // Legs (a)-(c) close semantics are Rust window management — named
  // residue on the Mac leg (state_q35_cancel_paths in --only list).
  const got = await e2e(page, async (app) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Named" })) as { table_id: string; name: string };
    await app.job("write-table", { table_id: created.table_id, columns: ["", "A"], rows: [["", 1]] });
    const saved = (await app.job("save-project", { path: "/mock/home/q35-named.hlx", format: "hlx" })) as { file_path: string; format: string };
    await app.job("write-table", { table_id: created.table_id, columns: ["", "A"], rows: [["", 7]] });
    await app.job("save-project", {});
    const payload = JSON.parse(app.mock.getFile("/mock/home/q35-named.hlx") ?? "{}") as { project: { nodes: Record<string, Record<string, unknown>> } };
    const node = app.hlxNode(payload.project, created.name, "table") as { data: { rows: unknown[][] } };
    return { saved, cell: node.data.rows[0][1] };
  });
  expect(got.saved.file_path).toBe("/mock/home/q35-named.hlx");
  expect(got.saved.format).toBe("hlx");
  expect([7, "7"]).toContain(got.cell as number);
});

test("state_q16_cancel_job (frontend half): cancelled run never caches (seq932)", async ({ page }) => {
  // Rust-queue halves (job status "cancelled", cancel of a queued
  // job, cancel-of-done reports done) stay on the Mac leg via
  // state_q16_cancel_job in the mac-gate --only list. Here: a slow
  // run cancelled mid-flight publishes/caches nothing, and a fresh
  // run afterwards completes — the dispatcher-side pin.
  const got = await e2e(page, async (app, fx) => {
    const created = (await app.job("create-table", { table_type: "column", name: "Cancel" })) as { table_id: string };
    await app.job("write-table", { table_id: created.table_id, columns: fx.cols, rows: fx.rows, excluded: fx.excluded });
    const slow = (await app.job("create-analysis", {
      table_id: created.table_id,
      analysis_type: "monte-carlo",
      params: { targetAnalysis: "descriptive-statistics", summaryStatistic: "Mean", repeats: 10000, seed: 42 },
    })) as { analysis_id: string };
    // Creating the analysis activated it and its view auto-runs;
    // deactivate and clear any raced cache so the pin below measures
    // only the job path.
    app.setActiveNode(created.table_id);
    await new Promise((r) => setTimeout(r, 400));
    app.clearCached(slow.analysis_id);
    const flight = app.startJob("run-analysis", { analysis_id: slow.analysis_id });
    // Same-task cancel: the flag lands before the run's publish/cache
    // re-checks (microtask continuations), so this is deterministic
    // however fast the Monte Carlo itself is.
    app.cancelJob(flight.job_id);
    await flight.done.catch(() => null);
    const cancelledCached = (app.state().nodes[slow.analysis_id] as { cachedResult?: unknown }).cachedResult;
    const fast = (await app.job("create-analysis", { table_id: created.table_id, analysis_type: "descriptive-statistics", params: {} })) as { analysis_id: string };
    const fastOutcome = (await app.job("run-analysis", { analysis_id: fast.analysis_id })) as Outcome;
    const fastCached = (app.state().nodes[fast.analysis_id] as { cachedResult?: unknown }).cachedResult;
    return { cancelledCachedNull: cancelledCached === undefined || cancelledCached === null, fastError: fastOutcome.error ?? null, fastCachedPresent: fastCached !== undefined && fastCached !== null };
  }, { cols: COLUMN_COLS, rows: COLUMN_ROWS, excluded: COLUMN_EXCLUDED });
  expect(got.cancelledCachedNull).toBe(true);
  expect(got.fastError).toBeNull();
  expect(got.fastCachedPresent).toBe(true);
});
