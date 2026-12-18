// FlowJo chain through the production MCP jobs (seq 935 verify,
// Round 27 Lane E): import-fcs -> apply-flow-compensation ->
// flow-population-stats -> build-graph/flow-histogram ->
// export-graph, all via executeJob on the mocked bridge.
//
// Verification note (why this file exists): the compensation ->
// gating -> plotting chain was already covered headless at the
// store-handle level — headless-flow.spec.ts (FCS -> compensation ->
// gates -> stats table -> Plotly graph -> Gating-ML, the whole flow
// in one test) plus headless-flow-comp{,2,3,4}.spec.ts (spillover
// spellings, hierarchy propagation to stats/plot/Gating-ML/table)
// and flow-gating.spec.ts (SampleView gating-tree UI). No spec drove
// the MCP dispatch jobs end to end, and there is no compensation UI
// panel in this build (applying compensation is a store/MCP surface;
// SampleView only displays it) — so the job-level chain is the
// genuinely missing link, added here without duplicating the
// handle-level specs. Same mock Fortessa ground truth as
// headless-flow.spec.ts (FITC+ 30% / PE+ 20% / APC+ 10% after
// compensation, PE+ inflated before it).
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e } from "./headless-helpers";
import { openHeadlessNumeric } from "../plane27/headless-harness";

test.beforeEach(async ({ page }) => {
  await openHeadlessNumeric(page);
});

test("FlowJo MCP chain: import-fcs -> compensate -> population stats -> flow graph export", async ({ page }) => {
  const fcsBytes = Array.from(readFileSync("tests/testdata/flow/fortessa-mock-comp.fcs"));
  const got = await e2e(page, async (app, bytes) => {
    app.enableFlow();
    app.mock.setFileBytes("/mock/home/fortessa-mock-comp.fcs", bytes);
    const imported = (await app.job("import-fcs", {
      path: "/mock/home/fortessa-mock-comp.fcs",
      sample_id: "chain-1",
      name: "Chain sample",
    })) as { sample_id: string; event_count: number; has_spillover: boolean; parameters: string[] };
    const sampleNode = (Object.values(app.state().nodes) as Array<Record<string, unknown>>).find((n) => n.type === "sample") as { id: string };
    const populations = [
      { id: "all", name: "All events", parentId: null },
      { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
      { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
      { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range", param: "APC-A", min: 1000 } },
    ];
    const rawStats = (await app.job("flow-population-stats", { sample_id: sampleNode.id, populations, name: "Raw stats" })) as {
      populations: Array<{ name: string; pct_total: number }>;
    };
    const comp = (await app.job("apply-flow-compensation", { sample_id: sampleNode.id, source: "file" })) as { applied?: boolean };
    const stats = (await app.job("flow-population-stats", { sample_id: sampleNode.id, populations, name: "Population stats" })) as {
      table_id: string;
      populations: Array<{ name: string; pct_total: number; count: number }>;
    };
    const graph = (await app.job("build-graph", { table_id: sampleNode.id, graph_type: "flow-histogram" })) as { graph_id: string };
    await app.job("export-graph", { graph_id: graph.graph_id, format: "svg", path: "/mock/home/flow-chain.svg" });
    const svg = app.mock.getFile("/mock/home/flow-chain.svg") ?? "";
    const statsNode = app.state().nodes[stats.table_id] as { type?: string; name?: string } | undefined;
    return {
      imported,
      sampleNodeId: sampleNode.id,
      rawPePct: rawStats.populations.find((p) => p.name === "PE+")?.pct_total,
      compApplied: comp.applied,
      pct: Object.fromEntries(stats.populations.map((p) => [p.name, p.pct_total])),
      statsTableType: statsNode?.type,
      statsTableName: statsNode?.name,
      svgHasSvg: svg.includes("<svg"),
      svgLength: svg.length,
    };
  }, fcsBytes);
  expect(got.imported.event_count).toBe(10000);
  expect(got.imported.has_spillover).toBe(true);
  expect(got.imported.parameters).toEqual(["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"]);
  expect(got.compApplied).toBe(true);
  // Known ground truth recovered after compensation (±1.5pp), and the
  // uncompensated PE+ gate was inflated by FITC spillover.
  expect(Math.abs(got.pct["FITC+"] - 30)).toBeLessThan(1.5);
  expect(Math.abs(got.pct["PE+"] - 20)).toBeLessThan(1.5);
  expect(Math.abs(got.pct["APC+"] - 10)).toBeLessThan(1.5);
  expect(got.rawPePct).toBeGreaterThan(got.pct["PE+"] + 5);
  expect(got.statsTableType).toBe("table");
  expect(got.statsTableName).toBe("Population stats");
  expect(got.svgHasSvg).toBe(true);
  expect(got.svgLength).toBeGreaterThan(0);
});
