// ONE end-to-end FlowJo flow test (Smit, Dec 16): FCS import →
// compensation → gating → population stats → stats table →
// Prism-style graph → export, on the mock Fortessa fixture with known
// ground truth (scripts/generate-flow-e2e-fcs.py: DN 40% / FITC+ 30% /
// PE+ 20% / APC+ 10%, $SPILLOVER applied). No public Fortessa +
// comp-controls dataset was usable; synthetic data closes the gap as
// far as it allows — real-instrument quirks remain unproven.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test("FlowJo flow end-to-end: FCS → compensation → gates → stats table → graph → export", async ({ page }) => {
  await openHeadlessApp(page);
  const fcsBytes = Array.from(readFileSync("tests/testdata/flow/fortessa-mock-comp.fcs"));

  const result = await e2e(page, async (app, bytes) => {
    const flow = app.flow;
    // 1. FCS import through the (mocked) Rust command.
    app.mock.setFileBytes("/mock/home/fortessa-mock-comp.fcs", bytes);
    const summary = await flow.importFcs("/mock/home/fortessa-mock-comp.fcs", "fortessa-1");
    const ref = flow.buildFlowSampleRef(summary);
    const paramNames = summary.parameters.map((p: { name: string }) => p.name);
    const columns: Float32Array[] = [];
    // Pull columns from the mock event store the way the app does.
    for (let i = 0; i < paramNames.length; i++) {
      const col = await (window as unknown as {
        __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[]> };
      }).__TAURI_INTERNALS__.invoke("flow_get_column", { sampleId: "fortessa-1", param: paramNames[i] });
      columns[i] = new Float32Array(col);
    }
    flow.loadSample("fortessa-1", columns, paramNames);

    const populations = [
      { id: "all", name: "All events", parentId: null },
      { id: "fitc", name: "FITC+", parentId: "all", predicate: { kind: "range", param: "FITC-A", min: 1000 } },
      { id: "pe", name: "PE+", parentId: "all", predicate: { kind: "range", param: "PE-A", min: 1000 } },
      { id: "apc", name: "APC+", parentId: "all", predicate: { kind: "range", param: "APC-A", min: 1000 } },
    ];
    const statsOf = () => {
      const cols = paramNames.map((n: string) => flow.getColumn("fortessa-1", n));
      const indices = flow.resolvePopulationIndices(cols, paramNames, populations);
      return flow.computePopulationStats(cols, paramNames, populations, indices);
    };

    // 2. Before compensation, FITC spillover inflates the PE+ gate.
    const rawStats = statsOf();

    // 3. Apply the file's spillover matrix (compensation).
    const comp = flow.applyCompensation("fortessa-1", {
      fluorochromes: summary.spillover.fluorochromes,
      matrix: summary.spillover.matrix,
      source: "file",
    });
    const stats = statsOf();
    const byName = Object.fromEntries(stats.map((s: { name: string; pctTotal: number; count: number }) => [s.name, s]));
    const rawByName = Object.fromEntries(rawStats.map((s: { name: string; pctTotal: number }) => [s.name, s]));

    // 4. Population stats → table.
    const table = flow.buildPopulationStatsTable(stats, paramNames);
    const csv = [table.columns.join(","), ...table.rows.map((r: (string | null)[]) => r.join(","))].join("\n");
    await app.native.writeFile("/mock/home/population-stats.csv", csv);

    // 5. Prism-style graph (bar of % Total) rendered + exported as SVG.
    const Plotly = await flow.loadPlotly();
    const positives = ["FITC+", "PE+", "APC+"];
    const svgUrl = await Plotly.toImage(
      {
        data: [{ type: "bar", x: positives, y: positives.map((n) => byName[n].pctTotal) }],
        layout: { title: { text: "Population (% of total)" }, yaxis: { title: { text: "% Total" } } },
      },
      { format: "svg", width: 640, height: 480, scale: 1 },
    );
    const svg = decodeURIComponent(svgUrl.replace(/^data:image\/svg\+xml,/, ""));
    await app.native.writeFile("/mock/home/populations.svg", svg);

    // 6. Gating-ML export of the gating tree.
    const gatingMl = flow.exportGatingMl({ ...ref, gating: { populations } });
    await app.native.writeFile("/mock/home/gating.xml", gatingMl);

    return {
      eventCount: summary.eventCount,
      instrument: summary.instrument,
      params: paramNames,
      spillFluors: summary.spillover.fluorochromes,
      compApplied: comp.applied,
      pct: Object.fromEntries(positives.map((n) => [n, byName[n].pctTotal])),
      counts: Object.fromEntries(positives.map((n) => [n, byName[n].count])),
      rawPePct: rawByName["PE+"].pctTotal,
      tableColumns: table.columns.slice(0, 5),
      tableRows: table.rows.map((r: (string | null)[]) => r.slice(0, 5)),
      files: app.mock.listFiles(),
      svgHasTitle: svg.includes("Population"),
      gatingMlHasFitc: gatingMl.includes("FITC"),
    };
  }, fcsBytes);

  expect(result.eventCount).toBe(10000);
  expect(result.instrument).toContain("Fortessa");
  expect(result.params).toEqual(["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"]);
  expect(result.spillFluors).toEqual(["FITC-A", "PE-A", "APC-A"]);
  expect(result.compApplied).toBe(true);
  // Known ground truth, recovered after compensation (±1.5pp).
  expect(Math.abs(result.pct["FITC+"] - 30)).toBeLessThan(1.5);
  expect(Math.abs(result.pct["PE+"] - 20)).toBeLessThan(1.5);
  expect(Math.abs(result.pct["APC+"] - 10)).toBeLessThan(1.5);
  // Compensation matters: uncompensated PE+ is inflated by FITC spill.
  expect(result.rawPePct).toBeGreaterThan(result.pct["PE+"] + 5);
  expect(result.tableColumns).toEqual(["Population", "% Parent", "% Grandparent", "% Total", "Events"]);
  expect(result.tableRows.map((r: (string | null)[]) => r[0])).toEqual(["All events", "FITC+", "PE+", "APC+"]);
  expect(result.svgHasTitle).toBe(true);
  expect(result.gatingMlHasFitc).toBe(true);
  expect(result.files).toEqual(
    expect.arrayContaining([
      "/mock/home/population-stats.csv",
      "/mock/home/populations.svg",
      "/mock/home/gating.xml",
    ]),
  );
});
