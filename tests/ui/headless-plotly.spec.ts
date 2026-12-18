// Migrated Plotly determinism cases (seq 932, Round 27 Lane E):
// e2e/mcp/cases_plotly_determinism.py's two pins, driven headless
// through build-graph / export-graph / create-figure /
// export-figure jobs on the mocked bridge. Same assertions as the
// Mac originals: byte-identical repeat SVG exports, fixed
// normalized ids, per-panel scopes, no duplicate ids. (The native
// save-dialog half of the Mac leg stays seq-750's reduced-checklist
// proof; export path resolution here is the mock FS.)
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e } from "./headless-helpers";
import { openHeadlessNumeric } from "../plane27/headless-harness";

test.beforeEach(async ({ page }) => {
  await openHeadlessNumeric(page);
});


// cases_plotly_determinism.py: the five Plotly random-id families and
// the fixed ids normalizePlotlySvg rewrites them to.
const ID_RES: Record<string, RegExp> = {
  defs: /defs-[0-9a-f]{6}/g,
  topdefs: /topdefs-[0-9a-f]{6}/g,
  clip: /clip[0-9a-f]{6}[a-z]*/g,
  legend: /legend[0-9a-f]{6}/g,
  trace: /trace[0-9a-f]{6}/g,
};
const FIXED_IDS: Record<string, string[]> = {
  defs: ["defs-000000"],
  topdefs: ["topdefs-000000"],
  clip: ["clip000000x", "clip000000xy", "clip000000xyplot", "clip000000y"],
  legend: ["legend000000"],
  trace: ["trace000000"],
};

function extractIds(svg: string): Record<string, string[]> {
  return Object.fromEntries(Object.entries(ID_RES).map(([k, rx]) => [k, [...new Set(svg.match(rx) ?? [])].sort()]));
}

function seedSurvival(): number[] {
  return Array.from(readFileSync("tests/testdata/survival.pzfx"));
}

test("plotly_svg_ids_deterministic: survival graph exported twice byte-identical (seq932)", async ({ page }) => {
  const svgs = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const table = (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>).find((n: { type: string }) => n.type === "table") as { id: string };
    const built = (await app.job("build-graph", { table_id: table.id, graph_type: "survival" })) as { graph_id: string };
    const outs: string[] = [];
    for (const n of [1, 2]) {
      await app.job("export-graph", { graph_id: built.graph_id, format: "svg", path: `/mock/home/plotly-pin-${n}.svg` });
      outs.push(app.mock.getFile(`/mock/home/plotly-pin-${n}.svg`) ?? "");
    }
    return outs;
  }, seedSurvival());
  expect(svgs[0].length).toBeGreaterThan(0);
  expect(svgs[1].length).toBeGreaterThan(0);
  const ids1 = extractIds(svgs[0]);
  expect(ids1).toEqual(extractIds(svgs[1]));
  for (const [family, fixed] of Object.entries(FIXED_IDS)) {
    expect(new Set(ids1[family]), `family ${family} normalized`).toEqual(new Set(fixed));
  }
  expect(svgs[0]).toBe(svgs[1]);
});

test("plotly_figure_svg_deterministic: 2-panel figure scopes p0/p1, no duplicate ids (seq932)", async ({ page }) => {
  const svgs = await e2e(page, async (app, bytes) => {
    app.mock.setFileBytes("/mock/home/survival.pzfx", bytes);
    await app.job("import-prism", { path: "/mock/home/survival.pzfx" });
    const table = (Object.values(app.state().nodes) as Array<{ id: string; type: string; name: string; tableType?: string; data?: { rows?: unknown[][]; columns?: string[] } }>).find((n: { type: string }) => n.type === "table") as { id: string };
    const gids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const built = (await app.job("build-graph", { table_id: table.id, graph_type: "survival" })) as { graph_id: string };
      gids.push(built.graph_id);
    }
    const fig = (await app.job("create-figure", { graph_ids: gids })) as { figure_id: string };
    const outs: string[] = [];
    for (const n of [1, 2]) {
      await app.job("export-figure", { figure_id: fig.figure_id, format: "svg", path: `/mock/home/plotly-figure-pin-${n}.svg` });
      outs.push(app.mock.getFile(`/mock/home/plotly-figure-pin-${n}.svg`) ?? "");
    }
    return outs;
  }, seedSurvival());
  expect(svgs[0].length).toBeGreaterThan(0);
  expect(svgs[0]).toBe(svgs[1]);
  expect(svgs[0]).toContain("clipp0");
  expect(svgs[0]).toContain("clipp1");
  const ids = [...svgs[0].matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const dups = [...new Set(ids.filter((v, i) => ids.indexOf(v) !== i))];
  expect(dups).toEqual([]);
});
