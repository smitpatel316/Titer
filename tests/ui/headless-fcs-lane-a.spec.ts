// FCS lane A E2E (Smit QA Dec 18, simulated mocked bridge): the flow
// dot plot had NO axis titles / X-Y parameter pickers visible, and
// drawing a rectangle made an annotation, not a gate. This spec
// drives the real UI: import the mock-Fortessa fixture, parameters +
// compensation display, gating via the Gating tree Add population
// (plus a sub-gate), a dot plot with visible pickers + titled axes,
// a rectangle gate DRAWN on the plot becoming a population with
// stats / % of parent, the gated sub-plot, and save/reopen. A second
// leg covers the synth-spill / int-gating / export-golden fixtures,
// all five plot builders, and gated FCS export + reimport.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test.use({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 1 });

const fortessa = Array.from(readFileSync("tests/testdata/flow/fortessa-mock-comp.fcs"));
const golden = Array.from(readFileSync("tests/testdata/flow/export-golden.fcs"));

/** A minimal FCS 3.1 file, generated in-spec (synthetic only). */
function makeFcs(opts: {
  name: string;
  params: string[];
  rows: number[][];
  datatype: "F" | "I";
  spillover?: string;
}): number[] {
  const bits = opts.datatype === "F" ? 32 : 16;
  const keywords: [string, string][] = [
    ["$BEGINANALYSIS", "0"], ["$BEGINDATA", "0"], ["$BEGINSTEXT", "0"],
    ["$BYTEORD", "1,2,3,4"], ["$DATATYPE", opts.datatype], ["$ENDANALYSIS", "0"],
    ["$ENDDATA", "0"], ["$ENDSTEXT", "0"], ["$FIL", opts.name], ["$MODE", "L"],
    ["$NEXTDATA", "0"], ["$PAR", String(opts.params.length)], ["$TOT", String(opts.rows.length)],
  ];
  opts.params.forEach((param, i) => {
    keywords.push([`$P${i + 1}B`, String(bits)], [`$P${i + 1}N`, param], [`$P${i + 1}R`, "262144"]);
  });
  if (opts.spillover) keywords.push(["$SPILLOVER", opts.spillover]);
  const rowBytes = opts.params.length * (bits / 8);
  let text = "";
  let beginData = 0;
  for (let i = 0; i < 6; i++) {
    const map = new Map(keywords);
    map.set("$BEGINDATA", String(beginData));
    map.set("$ENDDATA", String(beginData + opts.rows.length * rowBytes - 1));
    text = "/" + [...map.entries()].map(([k, v]) => `${k}/${v}`).join("/") + "/";
    const next = 58 + text.length;
    if (next === beginData) break;
    beginData = next;
  }
  const header =
    "FCS3.1    " +
    String(58).padStart(8) + String(58 + text.length - 1).padStart(8) +
    String(beginData).padStart(8) + String(beginData + opts.rows.length * rowBytes - 1).padStart(8) +
    "       0       0";
  const bytes = new Uint8Array(beginData + opts.rows.length * rowBytes);
  bytes.set(new TextEncoder().encode(header.slice(0, 58)), 0);
  bytes.set(new TextEncoder().encode(text), 58);
  const view = new DataView(bytes.buffer);
  let offset = beginData;
  for (const row of opts.rows) {
    for (const value of row) {
      if (opts.datatype === "F") view.setFloat32(offset, value, true);
      else view.setUint16(offset, value, true);
      offset += bits / 8;
    }
  }
  return Array.from(bytes);
}

async function openFlow(page: import("@playwright/test").Page) {
  await page.addInitScript(() => localStorage.setItem("titer.flow.enabled", "1"));
  await openHeadlessApp(page);
  await e2e(page, (app, bytes) => {
    app.mock.setFileBytes("/mock/home/fortessa-mock-comp.fcs", bytes);
  }, fortessa);
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { calls: { command: string; args: { event?: string } }[] } } }).__TITER_E2E_APP__;
    return app.mock.calls.some((c) => c.command === "plugin:event|listen" && c.args?.event === "open-in-tab");
  });
  await e2e(page, (app) =>
    app.mock.emitEvent("tauri://drag-drop", { paths: ["/mock/home/fortessa-mock-comp.fcs"], position: { x: 0, y: 0 } }),
  );
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
}

test("UI: import → parameters/compensation → tree gating → dot plot pickers/titles → drawn gate → stats → gated sub-plot → save/reopen", async ({ page }) => {
  await openFlow(page);

  // Parameters + compensation display on the sample sheet.
  await expect(page.getByRole("heading", { name: "Parameters" })).toBeVisible();
  for (const param of ["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"]) {
    await expect(page.getByText(param, { exact: false }).first()).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Compensation" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Spillover matrix" })).toContainText("FITC-A");
  await page.screenshot({ path: "test-results/fcs-lane-a-sample.png" });

  // Gating via the Gating tree Add population + gate editor.
  const tree = page.getByRole("region", { name: "Gating tree" });
  await tree.getByRole("textbox", { name: "New population name" }).fill("FITC+");
  await tree.getByRole("button", { name: "Add population" }).click();
  await tree.getByRole("button", { name: "FITC+", exact: true }).click();
  await page.getByRole("combobox", { name: "Gate parameter" }).selectOption("FITC-A");
  await page.getByRole("spinbutton", { name: "Minimum" }).fill("1000");
  await page.getByRole("button", { name: "Save range gate" }).click();
  await expect(tree.getByText(/FITC\+/).first()).toBeVisible();
  await expect(tree.getByText(/events · [\d.]+% of parent/)).toBeVisible({ timeout: 30000 });

  // Sub-gating: a child population inside FITC+.
  await tree.getByRole("textbox", { name: "New population name" }).fill("FITC hi");
  await tree.getByRole("combobox", { name: "Parent of the new population" }).selectOption({ label: "FITC+" });
  await tree.getByRole("button", { name: "Add population" }).click();
  await tree.getByRole("button", { name: "FITC hi", exact: true }).click();
  await page.getByRole("combobox", { name: "Gate parameter" }).selectOption("FITC-A");
  await page.getByRole("spinbutton", { name: "Minimum" }).fill("8000");
  await page.getByRole("button", { name: "Save range gate" }).click();
  await expect(tree.getByText(/FITC hi/)).toBeVisible();
  const treeText = await tree.innerText();
  expect(treeText).toMatch(/% of parent/);

  // Dot plot: visible X/Y pickers with defaults, titled axes.
  await page.getByRole("button", { name: /Flow dot plot/i }).click();
  const xPicker = page.getByRole("combobox", { name: "X parameter" });
  const yPicker = page.getByRole("combobox", { name: "Y parameter" });
  await expect(xPicker).toBeVisible({ timeout: 30000 });
  await expect(yPicker).toBeVisible();
  await expect(xPicker).toHaveValue("FSC-A");
  await expect(yPicker).toHaveValue("SSC-A");
  const axisTitles = () =>
    page.evaluate(() => {
      const plot = document.querySelector(".js-plotly-plot");
      return {
        x: plot?.querySelector(".xtitle")?.textContent ?? "",
        y: plot?.querySelector(".ytitle")?.textContent ?? "",
        title: plot?.querySelector(".gtitle")?.textContent ?? "",
      };
    });
  await expect.poll(async () => (await axisTitles()).x, { timeout: 30000 }).toBe("FSC-A");
  expect((await axisTitles()).y).toBe("SSC-A");

  // Pickers move the plot and its axis titles.
  await xPicker.selectOption("FITC-A");
  await yPicker.selectOption("PE-A");
  await expect.poll(async () => (await axisTitles()).x, { timeout: 30000 }).toBe("FITC-A");
  expect((await axisTitles()).y).toBe("PE-A");
  expect((await axisTitles()).title).toContain("PE-A vs FITC-A");

  // Drawing a rectangle with the gate tool makes a population with
  // stats — not an annotation.
  await page.getByRole("button", { name: "Rectangle gate" }).click();
  await expect(page.getByText(/becomes a population/)).toBeVisible();
  const plotBox = await page.locator(".js-plotly-plot").first().boundingBox();
  expect(plotBox).not.toBeNull();
  const { x, y, width, height } = plotBox!;
  await page.mouse.move(x + width * 0.4, y + height * 0.35);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.72, y + height * 0.68, { steps: 12 });
  await page.mouse.up();
  const statsList = page.getByRole("list", { name: "Population statistics" });
  await expect(statsList.getByText(/Gate 1: [\d,]+ events · [\d.]+% of parent · [\d.]+% of total/)).toBeVisible({
    timeout: 30000,
  });
  await expect(statsList.getByText(/FITC\+:/)).toBeVisible();
  const populationPicker = page.getByRole("combobox", { name: "Population", exact: true });
  await expect(populationPicker.locator("option", { hasText: "Gate 1" })).toHaveCount(1);
  await page.screenshot({ path: "test-results/fcs-lane-a-dot-gate.png" });

  // Gated sub-plot: restrict the plot to the drawn gate.
  await populationPicker.selectOption({ label: "Gate 1" });
  await expect.poll(async () => (await axisTitles()).title, { timeout: 30000 }).toContain("Gate 1");
  await page.screenshot({ path: "test-results/fcs-lane-a-gated-subplot.png" });

  // Save / reopen: serialize the live project, parse it back, reload
  // it — the sample, its gating tree and the graph picks survive.
  const saved = await e2e(page, (app) => {
    const project = app.doc.project();
    const text = app.projectFile.serializeProjectFile(project);
    const parsed = app.projectFile.parseProjectText(text);
    if ("error" in parsed) return { error: parsed.error as string };
    const nodes = Object.values(parsed.project.nodes) as {
      type: string;
      flowSample?: { gating?: { populations: { name: string }[] } };
      graphOptions?: { flowXParam?: string; flowYParam?: string };
    }[];
    const sample = nodes.find((n) => n.type === "sample");
    const graph = nodes.find((n) => n.graphOptions?.flowXParam);
    app.doc.loadProject({ ...parsed.project, filePath: "/mock/home/lane-a.hlx" });
    return {
      populations: sample?.flowSample?.gating?.populations.map((p) => p.name) ?? [],
      xParam: graph?.graphOptions?.flowXParam,
      yParam: graph?.graphOptions?.flowYParam,
    };
  });
  expect(saved.error).toBeUndefined();
  expect(saved.populations).toEqual(expect.arrayContaining(["FITC+", "FITC hi", "Gate 1"]));
  expect(saved.xParam).toBe("FITC-A");
  expect(saved.yParam).toBe("PE-A");
  await expect(page.getByRole("combobox", { name: "X parameter" })).toHaveValue("FITC-A", { timeout: 30000 });
});

test("fixtures: synth-spill compensation, int-gating, export-golden, five builders, gated export + reimport", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("titer.flow.enabled", "1"));
  await openHeadlessApp(page);

  // synth-spill: FITC spills 15% into PE; compensation recovers truth.
  const synthRows: number[][] = [];
  for (let i = 0; i < 1000; i++) synthRows.push([50000, 20000, 100, 100]); // DN
  for (let i = 0; i < 1000; i++) synthRows.push([50000, 20000, 10000, 100 + 0.15 * 10000]); // FITC+ observed
  const synthSpill = makeFcs({
    name: "synth-spill.fcs",
    params: ["FSC-A", "SSC-A", "FITC-A", "PE-A"],
    rows: synthRows,
    datatype: "F",
    spillover: "2,FITC-A,PE-A,1,0.15,0,1",
  });
  // int-gating: integer datatype, a clean CD4 gate.
  const intRows: number[][] = [];
  for (let i = 0; i < 500; i++) intRows.push([1000, 1000, 100, 100]);
  for (let i = 0; i < 500; i++) intRows.push([1000, 1000, 9000, 100]);
  const intGating = makeFcs({
    name: "int-gating.fcs",
    params: ["FSC-A", "SSC-A", "CD4", "CD8"],
    rows: intRows,
    datatype: "I",
  });

  const result = await e2e(
    page,
    async (app, arg: { synth: number[]; int: number[]; golden: number[] }) => {
      const flow = app.flow;
      app.mock.setFileBytes("/mock/home/synth-spill.fcs", arg.synth);
      app.mock.setFileBytes("/mock/home/int-gating.fcs", arg.int);
      app.mock.setFileBytes("/mock/home/export-golden.fcs", arg.golden);

      const load = async (path: string, id: string) => {
        const summary = await flow.importFcs(path, id);
        const names = summary.parameters.map((p: { name: string }) => p.name);
        const columns: Float32Array[] = [];
        for (const name of names) {
          const col = await (window as unknown as {
            __TAURI_INTERNALS__: { invoke: (c: string, a: unknown) => Promise<number[]> };
          }).__TAURI_INTERNALS__.invoke("flow_get_column", { sampleId: id, param: name });
          columns.push(new Float32Array(col));
        }
        flow.loadSample(id, columns, names);
        return { summary, names };
      };

      const synth = await load("/mock/home/synth-spill.fcs", "synth-1");
      const peBefore = flow.getColumn("synth-1", "PE-A")[1500];
      const comp = flow.applyCompensation("synth-1", {
        fluorochromes: synth.summary.spillover.fluorochromes,
        matrix: synth.summary.spillover.matrix,
        source: "file",
      });
      const peAfter = flow.getColumn("synth-1", "PE-A")[1500];

      const intSample = await load("/mock/home/int-gating.fcs", "int-1");
      const goldenSample = await load("/mock/home/export-golden.fcs", "golden-1");

      // All five builders: trace type + titled axes.
      const axes = { sampleId: "int-1", xParam: "CD4", yParam: "CD8" };
      const populations = [
        { id: "all", name: "All events", parentId: null },
        { id: "cd4", name: "CD4+", parentId: "all", predicate: { kind: "range", param: "CD4", min: 1000 } },
      ];
      const builders = {
        dot: flow.buildFlowDotPlot({ ...axes, gateOverlay: [{ kind: "rect", xParam: "CD4", yParam: "CD8", xMin: 1000, xMax: 20000, yMin: 0, yMax: 500 }] }),
        density: flow.buildFlowDensityPlot(axes),
        contour: flow.buildFlowContourPlot(axes),
        pseudocolor: flow.buildFlowPseudocolorPlot(axes),
        histogram: flow.buildFlowHistogram({ sampleId: "int-1", param: "CD4", populationId: "cd4", gatingPopulations: populations }),
      };
      const figInfo = Object.fromEntries(
        Object.entries(builders).map(([name, fig]: [string, { data: { type: string }[]; layout: Record<string, { title?: { text?: string } }> }]) => [
          name,
          {
            trace: fig.data[0]?.type,
            xTitle: fig.layout.xaxis?.title?.text,
            yTitle: fig.layout.yaxis?.title?.text,
            shapes: (fig.layout as { shapes?: unknown[] }).shapes?.length ?? 0,
          },
        ]),
      );

      // Stats + gated FCS export, then reimport the exported file.
      const cols = intSample.names.map((n: string) => flow.getColumn("int-1", n));
      const indices = flow.resolvePopulationIndices(cols, intSample.names, populations);
      const stats = flow.computePopulationStats(cols, intSample.names, populations, indices);
      const exported = await flow.exportFcs({
        sampleId: "int-1",
        populationId: "cd4",
        populations,
        path: "/mock/home/int-gating - CD4+.fcs",
        name: "int-gating - CD4+.fcs",
        parameters: intSample.names.map((name: string) => ({ name })),
      });
      const reimported = await flow.importFcs("/mock/home/int-gating - CD4+.fcs", "int-reimport");

      return {
        synthParams: synth.names,
        spillFluors: synth.summary.spillover.fluorochromes,
        compApplied: comp.applied,
        peBefore,
        peAfter,
        intEvents: intSample.summary.eventCount,
        goldenEvents: goldenSample.summary.eventCount,
        goldenParams: goldenSample.names,
        figInfo,
        cd4: stats.find((s: { id: string }) => s.id === "cd4"),
        exported,
        reimportedEvents: reimported.eventCount,
        reimportedParams: reimported.parameters.map((p: { name: string }) => p.name),
        unhandled: [...app.mock.unhandled],
      };
    },
    { synth: synthSpill, int: intGating, golden },
  );

  expect(result.synthParams).toEqual(["FSC-A", "SSC-A", "FITC-A", "PE-A"]);
  expect(result.spillFluors).toEqual(["FITC-A", "PE-A"]);
  expect(result.compApplied).toBe(true);
  expect(result.peBefore).toBeGreaterThan(1000); // spill-inflated
  expect(Math.abs(result.peAfter - 100)).toBeLessThan(1); // compensated back to truth
  expect(result.intEvents).toBe(1000);
  expect(result.goldenEvents).toBe(2);
  expect(result.goldenParams).toEqual(["FSC-A", "SSC-A", "CD4"]);
  expect(result.figInfo.dot).toMatchObject({ trace: "scattergl", xTitle: "CD4", yTitle: "CD8", shapes: 1 });
  expect(result.figInfo.density).toMatchObject({ trace: "heatmap", xTitle: "CD4", yTitle: "CD8" });
  expect(result.figInfo.contour).toMatchObject({ trace: "contour", xTitle: "CD4", yTitle: "CD8" });
  expect(result.figInfo.pseudocolor).toMatchObject({ trace: "scattergl", xTitle: "CD4", yTitle: "CD8" });
  expect(result.figInfo.histogram).toMatchObject({ trace: "bar", xTitle: "CD4", yTitle: "Count" });
  expect(result.cd4.count).toBe(500);
  expect(result.cd4.pctParent).toBe(50);
  expect(result.cd4.pctTotal).toBe(50);
  expect(result.exported.eventCount).toBe(500);
  expect(result.exported.totalEvents).toBe(1000);
  expect(result.reimportedEvents).toBe(500);
  expect(result.reimportedParams).toEqual(["FSC-A", "SSC-A", "CD4", "CD8"]);
  expect(result.unhandled).toEqual([]);
});
