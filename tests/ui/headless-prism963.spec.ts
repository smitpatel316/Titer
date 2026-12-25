// Seq963 headless E2E: the real Prism 11.2 descriptive + ROC specimens
// import in the mocked app (analysis nodes land, ROC re-joins to
// Truth/Score), write back to .prism through the bridge FS, and
// re-import with the analyses intact — the entry path a user takes,
// not just the converter functions in node.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test.beforeEach(async ({ page }) => {
  await openHeadlessApp(page);
});

const specimen = (name: string) =>
  readFileSync(join(process.cwd(), "qa", "prism-11", "seq963", name)).toString("base64");

test("seq963 descriptive specimen imports, writes back, re-imports in the app", async ({ page }) => {
  const result = await e2e(page, async (app, b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const imported = await app.prism.convertPrism(bytes, "seq963-descriptive-default.prism");
    const analyses = (Object.values(imported.project.nodes) as Array<{
      type: string;
      analysisType: string;
      analysisParams: { sets?: string[] };
    }>).filter((n) => n.type === "analysis");
    const written = await app.prism.writePrism(imported.project, "2.16.0");
    await app.native.writeFile("/mock/home/desc.prism", written.bytes);
    const back = await app.prism.convertPrism(written.bytes, "desc.prism");
    return {
      types: analyses.map((a) => a.analysisType),
      sets: analyses[0]?.analysisParams.sets,
      unsupported: imported.report.analysesUnsupported,
      notWritten: written.report.analysesNotWritten,
      backTypes: (Object.values(back.project.nodes) as Array<{ type: string; analysisType: string }>)
        .filter((n) => n.type === "analysis")
        .map((n) => n.analysisType),
      files: app.mock.listFiles(),
    };
  }, specimen("seq963-descriptive-default.prism"));
  expect(result.types).toEqual(["descriptive-statistics"]);
  expect(result.sets).toEqual(["Alpha", "Beta"]);
  expect(result.unsupported).toEqual([]);
  expect(result.notWritten).toEqual([]);
  expect(result.backTypes).toEqual(["descriptive-statistics"]);
  expect(result.files).toContain("/mock/home/desc.prism");
});

test("seq963 ROC specimen re-joins to Truth/Score and round-trips in the app", async ({ page }) => {
  const result = await e2e(page, async (app, b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const imported = await app.prism.convertPrism(bytes, "seq963-roc-default.prism");
    const nodes = Object.values(imported.project.nodes) as Array<{
      type: string;
      analysisType?: string;
      analysisParams?: { positive?: string };
      data?: { columns: string[]; rows: unknown[] };
    }>;
    const analysis = nodes.find((n) => n.type === "analysis");
    const table = nodes.find((n) => n.type === "table");
    const written = await app.prism.writePrism(imported.project, "2.16.0");
    const back = await app.prism.convertPrism(written.bytes, "roc.prism");
    return {
      type: analysis?.analysisType,
      positive: analysis?.analysisParams?.positive,
      columns: table?.data?.columns,
      rows: table?.data?.rows.length,
      unsupported: imported.report.analysesUnsupported,
      notWritten: written.report.analysesNotWritten,
      writeIssues: written.report.issues.map((i: { message: string }) => i.message),
      backTypes: (Object.values(back.project.nodes) as Array<{ type: string; analysisType: string }>)
        .filter((n) => n.type === "analysis")
        .map((n) => n.analysisType),
    };
  }, specimen("seq963-roc-default.prism"));
  expect(result.type).toBe("roc-curve");
  expect(result.positive).toBe("Patient");
  expect(result.columns).toEqual(["Title", "Truth", "Score"]);
  expect(result.rows).toBe(12);
  expect(result.unsupported).toEqual([]);
  expect(result.notWritten).toEqual([]);
  expect(result.writeIssues.some((m: string) => m.includes("derived score columns"))).toBe(true);
  expect(result.backTypes).toEqual(["roc-curve"]);
});

test("seq962 layout specimen rebuilds as a figure over its regenerated graph in the app", async ({ page }) => {
  const b64 = readFileSync(
    join(process.cwd(), "qa", "prism-11", "seq701", "seq701-layout-linked-table.prism"),
  ).toString("base64");
  const result = await e2e(page, async (app, arg) => {
    const bytes = Uint8Array.from(atob(arg), (c) => c.charCodeAt(0));
    const imported = await app.prism.convertPrism(bytes, "seq701-layout-linked-table.prism");
    const plans = await app.prism.planGraphRegeneration(await app.prism.loadZip(bytes), imported);
    const nodes = { ...imported.project.nodes };
    let seq = 0;
    const report = app.prism.applyRegenDecisions(
      plans,
      plans.map((p: { proposalId: string; reconstructible: boolean }) => ({
        proposalId: p.proposalId,
        action: p.reconstructible ? "confirm" : "skip",
      })),
      {
        getState: () => ({ nodes }),
        createGraph: (parentId: string, graphType: string) => {
          const id = `e2e-graph-${++seq}`;
          nodes[id] = { id, type: "graph", name: "Graph", parentId, graphType };
          return id;
        },
        createFigure: (graphIds: string[]) => {
          const id = `e2e-figure-${++seq}`;
          nodes[id] = { id, type: "figure", name: "Figure", parentId: null, panels: graphIds };
          return id;
        },
        renameNode: (id: string, name: string) => {
          if (nodes[id]) nodes[id].name = name;
        },
      },
    );
    return {
      layouts: plans.flatMap((p: { layouts?: { title: string }[] }) => (p.layouts ?? []).map((l) => l.title)),
      figures: report.figures,
      figureName: report.figures[0] ? nodes[report.figures[0].figureId]?.name : null,
      warnings: report.warnings,
    };
  }, b64);
  expect(result.layouts).toEqual(["Layout 1", "Layout 1"]);
  expect(result.figures).toHaveLength(1);
  expect(result.figures[0].graphIds).toHaveLength(2);
  expect(result.figureName).toBe("Layout 1");
  // Lane A: the estimation plot rebuilds too — complete figure, no warning.
  expect(result.warnings).toEqual([]);
});

test("Lane A MLR specimen result graphs rebuild linked in the app", async ({ page }) => {
  const b64 = readFileSync(
    join(process.cwd(), "qa", "prism-11", "seq701", "seq701-multiple-regression.prism"),
  ).toString("base64");
  const result = await e2e(page, async (app, arg) => {
    const bytes = Uint8Array.from(atob(arg), (c) => c.charCodeAt(0));
    const imported = await app.prism.convertPrism(bytes, "seq701-multiple-regression.prism");
    const plans = await app.prism.planGraphRegeneration(await app.prism.loadZip(bytes), imported);
    const nodes = { ...imported.project.nodes };
    let seq = 0;
    const report = app.prism.applyRegenDecisions(
      plans,
      plans.map((p: { proposalId: string }) => ({ proposalId: p.proposalId, action: "confirm" })),
      {
        getState: () => ({ nodes }),
        createGraph: (parentId: string, graphType: string, graphOptions: unknown) => {
          const id = `e2e-graph-${++seq}`;
          nodes[id] = { id, type: "graph", name: "Graph", parentId, graphType, graphOptions };
          return id;
        },
        renameNode: (id: string, name: string) => {
          if (nodes[id]) nodes[id].name = name;
        },
      },
    );
    return {
      plans: plans.map((p: { prismTitle: string; graphType: string; reconstructible: boolean }) => [
        p.prismTitle.split(":")[0],
        p.graphType,
        p.reconstructible,
      ]),
      created: report.created.map((c: { graphId: string; graphType: string }) => [
        c.graphType,
        nodes[c.graphId]?.graphOptions?.mlrAnalysisId ? "mlr" : nodes[c.graphId]?.graphOptions?.heatmapCorrelation ?? "",
      ]),
    };
  }, b64);
  expect(result.plans).toEqual([
    ["Actual vs Predicted plot", "observed-fitted", true],
    ["Residual plot", "residuals", true],
    ["Parameter covariance", "covariance-heatmap", true],
    ["Pearson r", "heatmap", true],
  ]);
  expect(result.created).toEqual([
    ["observed-fitted", "mlr"],
    ["residuals", "mlr"],
    ["covariance-heatmap", "mlr"],
    ["heatmap", "pearson"],
  ]);
});
