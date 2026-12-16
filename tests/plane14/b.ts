/// <reference types="node" />
// Lane B (stats/tables/store) CodeRabbit pins, Round 14.
// Run: node --import tsx tests/plane14/b.ts
// FIX pins FAIL on base origin/main 6458ce43 and pass on the lane head;
// CONTROL pins pass on both. Boots the real WebR engine once (fc.ts pattern)
// for the runner-level checks. test:plane14 npm wiring lands at Atlas drain.
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { runAnalysis } from "../../src/stats";
import { readTable, xyDataSetAt, type Column } from "../../src/lib/dataset";
import { gaussianKde, kdeOnGrid, silvermanBandwidth } from "../../src/lib/kde";
import { convertPrism } from "../../src/lib/prism";
import { buildPrism } from "../../converter/tests/build-prism";
import { scanPluginRCodeExtended, scanPluginRCodeRuntime } from "../../src/plugins/gates";
import { buildTableData } from "../../src/store/mcp-dispatch-types";
import { prepareFit } from "../../src/stats/xy/nonlinear-options";
import { describe } from "../../src/stats/column/base";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { disconnectR, setPackageRepo, startR } from "../../src/stats/webr";
import type { TableData } from "../../src/store/types";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const relClose = (a: number | null | undefined, want: number, tol = 1e-6): boolean =>
  a != null && Number.isFinite(a) && Math.abs(a / want - 1) <= tol;
const xyTable = (xs: number[], ys: number[]): TableData => ({
  columns: ["Title", "X", "Y"],
  rows: xs.map((x, i) => ["", String(x), String(ys[i])]),
});
const col = (name: string, values: number[]): Column =>
  ({
    name,
    values,
    byRow: values,
    rows: values.map((_, i) => i),
    cells: values.map(String),
  }) as Column;

const main = async () => {
  // ── Low#45: replicate pin vs bare same-name column (dataset.ts) ───────
  await check("Low45 FIX xyDataSetAt pools Dose_1/Dose_2 with the recorded import extent", () => {
    const cols = [col("X", [1, 2]), col("Dose", [10, 11]), col("Dose_1", [20, 21]), col("Dose_2", [22, 23])];
    const ds = xyDataSetAt(cols, 2, "Dose", 2);
    deepStrictEqual(ds?.columns.map((c) => c.name), ["Dose_1", "Dose_2"]);
  });
  await check("Low45 CONTROL replicates-only pin still pools", () => {
    const cols = [col("X", [1, 2]), col("Dose_1", [20, 21]), col("Dose_2", [22, 23])];
    deepStrictEqual(xyDataSetAt(cols, 1, "Dose")?.columns.map((c) => c.name), ["Dose_1", "Dose_2"]);
  });
  await check("Low45 CONTROL pin without recorded extent keeps the stale-column guard", () => {
    const cols = [col("X", [1, 2]), col("Dose", [10, 11]), col("Dose_1", [20, 21]), col("Dose_2", [22, 23])];
    strictEqual(xyDataSetAt(cols, 2, "Dose"), undefined);
  });

  // ── Low#46: raw _MEAN titles (prism.ts setNameOf / isSummary) ─────────
  const analysisOf = (res: Awaited<ReturnType<typeof convertPrism>>) =>
    Object.values(res.project.nodes).find((n) => n.type === "analysis");
  await check("Low46 FIX raw Response_MEAN dataset keeps its title in sets", async () => {
    const res = await convertPrism(
      new Uint8Array(
        await buildPrism({
          tables: [{
            sheetTitle: "Cols", format: "column", dataFormat: "y_single",
            sets: [
              { uid: "C0000001", title: "Response_MEAN", format: "y_single", replicates: [1] },
              { uid: "C0000002", title: "Other", format: "y_single", replicates: [1] },
            ],
            csv: [["1", "4"], ["2", "5"], ["3", "6"]],
          }],
          analyses: [{
            title: "One-way", analysisClass: "ONE_WAY_ANOVA",
            inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }],
            params: { content: { experimentalDesign: "ORDINARY_ANOVA", postTests: { type: "PAIRWISE_TESTS", pairwiseTests: {
              meansDesignType: "COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS_SINGLE_FAMILY",
              pairwiseDesign: { type: "ALL_VS_ALL" },
              multipleComparisons: { type: "STATISTICAL", statistical: { test: "TUKEY" } },
            } } } },
          }],
        }),
      ),
      "low46.prism",
    );
    deepStrictEqual(analysisOf(res)?.analysisParams?.sets, ["Response_MEAN", "Other"]);
  });
  await check("Low46 CONTROL generated summary suffix still strips to the set name", async () => {
    const res = await convertPrism(
      new Uint8Array(
        await buildPrism({
          tables: [{
            sheetTitle: "Cols", format: "column", dataFormat: "y_sd_n",
            sets: [
              { uid: "C0000001", title: "Resp", format: "y_sd_n", replicates: [1, 2, 3] },
              { uid: "C0000002", title: "Other", format: "y_sd_n", replicates: [1, 2, 3] },
            ],
            csv: [["1", "2", "3", "4", "5", "6"], ["2", "3", "4", "5", "6", "7"], ["3", "4", "5", "6", "7", "8"]],
          }],
          analyses: [{
            title: "One-way", analysisClass: "ONE_WAY_ANOVA",
            inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }],
            params: { content: { experimentalDesign: "ORDINARY_ANOVA" } },
          }],
        }),
      ),
      "low46ctl.prism",
    );
    deepStrictEqual(analysisOf(res)?.analysisParams?.sets, ["Resp", "Other"]);
  });

  // ── Low#65: env-assign ban needs the call form (gates.ts) ─────────────
  const flagged = (code: string, scan: (c: string) => { message: string }[]) =>
    scan(code).some((f) => f.message.includes("reassign a function's"));
  await check("Low65 FIX install scan allows plain environment binding", () => {
    ok(!flagged("environment <- 1\nc(v = environment)", scanPluginRCodeExtended));
  });
  await check("Low65 FIX runtime scan allows plain environment binding", () => {
    ok(!flagged("environment <- 1\nc(v = environment)", scanPluginRCodeRuntime));
  });
  await check("Low65 CONTROL call-form reparenting still flagged by both scans", () => {
    for (const code of ["environment(f) <- e", "parent.env(e) <- e"]) {
      ok(flagged(code, scanPluginRCodeExtended), `extended missed ${code}`);
      ok(flagged(code, scanPluginRCodeRuntime), `runtime missed ${code}`);
    }
  });

  // ── Low#212: schema generator regenerates the shipped JSON ────────────
  await check("Low212 FIX generator exits 0 and reproduces the JSON byte-identically", () => {
    const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));
    const jsonPath = resolve(root, "src-tauri/src/analysis-params-schema.json");
    const before = readFileSync(jsonPath, "utf8");
    execFileSync("python3", ["scripts/generate-analysis-params-schema.py"], { cwd: root, stdio: "pipe" });
    const after = readFileSync(jsonPath, "utf8");
    strictEqual(after, before);
    const schema = JSON.parse(after) as Record<string, { params: { name: string; enum?: string[]; description?: string }[] }>;
    strictEqual(Object.keys(schema).length, 62);
    const t = schema["competing-risks"]?.params.find((p) => p.name === "time");
    ok(t?.description?.includes("follow-up-time"), `competing-risks time description lost: ${t?.description}`);
    const df = schema["rm-anova"]?.params.find((p) => p.name === "dfMethod");
    deepStrictEqual(df?.enum, ["legacy", "satterthwaite", "kenward-roger", "auto"]);
  });

  // ── Low#279 / Low#280: KDE extreme scaling (kde.ts) ───────────────────
  await check("Low279 FIX kdeOnGrid small path scales extremes before exact sum", () => {
    const vals = [-1e308, 1e308];
    const h = silvermanBandwidth(vals) * 2;
    const y = kdeOnGrid(vals, h, [-1e308, 1e308]);
    const want = kdeOnGrid([-1, 1], h / 1e308, [1])[0]! / 1e308;
    ok(relClose(y[1], want, 1e-9), `endpoint density ${y[1]} != scaled ${want}`);
  });
  await check("Low279 CONTROL ordinary kdeOnGrid unchanged finite", () => {
    const y = kdeOnGrid([1, 2, 3, 4], 0.5, [2.5]);
    ok(y[0]! > 0 && Number.isFinite(y[0]), `y=${y[0]}`);
  });
  await check("Low280 FIX clamped KDE coordinates share one density", () => {
    const vals = [1e308, 1e308];
    const { x, y } = gaussianKde(vals, silvermanBandwidth(vals), 64);
    const clamped = x.map((v, i) => (v === Number.MAX_VALUE ? i : -1)).filter((i) => i >= 0);
    ok(clamped.length > 0, "no clamped coordinates");
    const first = y[clamped[0]!];
    ok(clamped.every((i) => y[i] === first), `tail densities differ across one coordinate: ${clamped.map((i) => y[i]).join(",")}`);
    const atMax = kdeOnGrid(vals, silvermanBandwidth(vals), [Number.MAX_VALUE])[0];
    ok(relClose(first, atMax!, 1e-9), `tail ${first} != density at MAX_VALUE ${atMax}`);
  });
  await check("Low280 CONTROL ordinary gaussianKde finite curve", () => {
    const { x, y } = gaussianKde([1, 2, 3, 4], silvermanBandwidth([1, 2, 3, 4]), 16);
    ok(x.every(Number.isFinite) && y.every((v) => Number.isFinite(v) && v > 0), `y=${y.join(",")}`);
  });

  // ── Low#82 CONTROL: already fixed on main (normalized keys) ───────────
  await check("Low82 CONTROL buildTableData normalizes 00,01 keys to 0,1 (already-fixed)", () => {
    const job = { job_id: "j", project_id: "p1", action: "write-table", args: {}, status: "queued" } as never;
    const data = buildTableData(job, "column", ["Title", "A"], [["r", "1"]], undefined, ["00,01"], undefined, {
      "00,01": "yellow",
    });
    deepStrictEqual(data.excluded, ["0,1"]);
    strictEqual(data.cellBackgrounds?.["0,1"], "yellow");
  });

  // ── Low#109: distinct-X guard vs through-origin (prepareFit) ──────────
  await check("Low109 FIX prepareFit accepts repeated X for through-origin", () => {
    const res = prepareFit(readTable(xyTable([2, 2, 2], [1, 2, 3])).columns, "Y", "line-through-origin");
    ok(!("error" in res), `error=${"error" in res ? res.error : ""}`);
  });
  await check("Low109 FIX prepareFit accepts fixed-slope through-origin on zero X", () => {
    const res = prepareFit(readTable(xyTable([0, 0, 0], [1, 2, 3])).columns, "Y", "line-through-origin", 1);
    ok(!("error" in res), `error=${"error" in res ? res.error : ""}`);
  });
  await check("Low109 CONTROL line still rejects a single distinct X", () => {
    const res = prepareFit(readTable(xyTable([2, 2, 2], [1, 2, 3])).columns, "Y", "line");
    ok("error" in res, "line accepted single-X data");
  });
  await check("Low109 CONTROL estimated through-origin still rejects all-zero X", () => {
    const res = prepareFit(readTable(xyTable([0, 0, 0], [1, 2, 3])).columns, "Y", "line-through-origin");
    ok("error" in res, "through-origin accepted all-zero X");
  });

  // ── Low#113: summary t scale must keep the mean difference finite ─────
  await check("Low113 FIX summaryCode doubles the divisor when scaled means would overflow on subtraction", () => {
    const q = 2 ** -498;
    const code = compareTwoGroupsSpec.summaryCode!(
      [
        { name: "A", values: [], mean: q * 1e308, sd: 1.4 * q, n: 2 },
        { name: "B", values: [], mean: -q * 1e308, sd: 1.4 * q, n: 2 },
      ] as never,
      { paired: false, gaussian: true, equalVariance: true, tails: "two-sided" } as never,
    )!;
    const m = /m<-m\/([0-9.eE+-]+)/.exec(code);
    ok(m, `no scale statement in: ${code.slice(0, 120)}`);
    strictEqual(Number.parseFloat(m[1]!), 2 ** -497);
  });
  await check("Low113 CONTROL ordinary summaries stay unscaled", () => {
    const code = compareTwoGroupsSpec.summaryCode!(
      [
        { name: "A", values: [], mean: 1, sd: 1, n: 2 },
        { name: "B", values: [], mean: 5, sd: 1, n: 2 },
      ] as never,
      { paired: false, gaussian: true, equalVariance: true, tails: "two-sided" } as never,
    )!;
    ok(!code.includes("m<-m/"), `unexpected scaling: ${code.slice(0, 120)}`);
  });

  // ── Engine boot (repo server + WebR), as in tests/plane11/fc.ts ───────
  const REPO_DIR = resolve(fileURLToPath(new URL("../../webr-repo/", import.meta.url)));
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
    const file = resolve(REPO_DIR, path);
    if (!path || !file.startsWith(REPO_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  setPackageRepo(`http://127.0.0.1:${(server.address() as { port: number }).port}`, { allowCdnFallback: false });
  await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

  const slopeOf = (out: Awaited<ReturnType<typeof runAnalysis>>) =>
    "error" in out && out.error
      ? undefined
      : (out as { stats?: { label: string; value: number | null }[]; fit?: { rows: { label: string; values: (number | null)[] }[] } }).stats?.find((s) => s.label === "Slope")?.value ??
        (out as { fit?: { rows: { label: string; values: (number | null)[] }[] } }).fit?.rows.find((r) => r.label === "Slope")?.values[0];

  // ── Low#45 integration: imported params run on the imported table ─────
  await check("Low45 FIX imported Dose replicates analysis runs (no moved-column error)", async () => {
    const res = await convertPrism(
      new Uint8Array(
        await buildPrism({
          tables: [{
            sheetTitle: "XY", format: "xy", dataFormat: "y_replicates",
            x: { uid: "X0000001", title: "X", format: "y_single", replicates: [1] },
            sets: [
              { uid: "C0000001", title: "Dose", format: "y_single", replicates: [10] },
              { uid: "C0000002", title: "Dose", format: "y_replicates", replicates: [20, 21] },
            ],
            csv: [["1", "10", "20", "21"], ["2", "11", "22", "23"], ["3", "12", "24", "25"], ["4", "13", "26", "27"]],
          }],
          analyses: [{
            title: "Linear Dose", analysisClass: "SIMPLE_LINEAR_REGRESSION",
            inputDataSets: [{ uid: "C0000002", title: "Dose" }],
          }],
        }),
      ),
      "low45.prism",
    );
    const node = analysisOf(res)!;
    const tableNode = Object.values(res.project.nodes).find((n) => n.type === "table")!;
    const out = await runAnalysis("linear-regression", tableNode.data!, node.analysisParams as never);
    const slope = slopeOf(out);
    ok(!("error" in out && out.error), `run error: ${"error" in out ? out.error : ""}`);
    ok(slope != null && Number.isFinite(slope), `slope=${slope}`);
  });

  // ── Low#105: coefFactor ratio underflow (multiple regression) ─────────
  await check("Low105 FIX multiple-regression slope/SE survive scale-ratio underflow", async () => {
    const k = [-2, -1, 0, 1, 2];
    const e = [1, -2, 2, -2, 1].map((v) => v / 8);
    const table: TableData = {
      columns: ["Title", "Y", "X"],
      rows: k.map((ki, i) => ["", String((ki + e[i]!) * 2 ** -550), String((1 + ki * 2 ** -50) * 2 ** 545)]),
    };
    const out = (await runAnalysis("multiple-regression", table, { dependent: "Y" } as never)) as unknown as {
      error?: string;
      coefficients?: { term: string; estimate: number | null; stdError: number | null }[];
    };
    const c = out.coefficients?.find((v) => v.term === "X");
    ok(!out.error, `run error: ${out.error ?? ""}`);
    ok(relClose(c?.estimate, 2.65249474e-315, 0.01), `slope=${c?.estimate}`);
    ok(relClose(c?.stdError, 2.2649986e-316, 0.01), `slopeSE=${c?.stdError}`);
  });

  // ── Low#106: covariance factors multiplied before applying ────────────
  await check("Low106 FIX multiple-regression intercept variance survives factor squaring", async () => {
    const k = [-2, -1, 0, 1, 2];
    const d = [1, -2, 2, -2, 1];
    const table: TableData = {
      columns: ["Title", "Y", "X"],
      rows: k.map((ki, i) => ["", String(ki * 2 ** 530 + d[i]! * 2 ** 485), String(ki * 2 ** 530)]),
    };
    const out = (await runAnalysis("multiple-regression", table, { dependent: "Y" } as never)) as unknown as {
      error?: string;
      covariance?: { values: (number | null)[][] };
    };
    ok(!out.error, `run error: ${out.error ?? ""}`);
    ok(relClose(out.covariance?.values[0]?.[0], 9.31e291, 0.01), `intercept var=${out.covariance?.values[0]?.[0]}`);
  });

  // ── Low#107: R back-transform overflow (linear regression) ────────────
  await check("Low107 FIX linear-regression slope survives co*sy overflow", async () => {
    const xs = [-2, -1, 0, 1, 2].map((v) => v * 2 ** 500);
    const ys = [-1, -1, 0, 1, 1].map((v) => v * 1.7 * 2 ** 1023);
    const out = await runAnalysis("linear-regression", xyTable(xs, ys), { y: "Y" } as never);
    const slope = slopeOf(out);
    ok(!("error" in out && out.error), `run error: ${"error" in out ? out.error : ""}`);
    ok(relClose(slope, 2.80084e157, 1e-6), `slope=${slope}`);
  });
  await check("Low107 CONTROL tiny-magnitude slope keeps the multiply-first path", async () => {
    const out = await runAnalysis(
      "linear-regression",
      {
        columns: ["Title", "X", "Y"],
        rows: [
          ["", "1e-308", "5.1e-309"],
          ["", "5e-309", "2.6e-309"],
          ["", "2e-309", "1.1e-309"],
          ["", "1e-309", "4.9e-310"],
          ["", "3e-309", "1.6e-309"],
        ],
      },
      { forceOrigin: false } as never,
    );
    ok(relClose(slopeOf(out), 0.5069291339, 1e-6), `slope=${slopeOf(out)}`);
  });

  // ── Low#108: through-origin R² denominator (nonlinear fit) ────────────
  await check("Low108 FIX through-origin R² uses the uncentered denominator", async () => {
    const out = (await runAnalysis("nonlinear-regression", xyTable([1, 2, 3], [5, 5, 5]), {
      y: "Y",
      model: "line-through-origin",
    } as never)) as unknown as { error?: string; fit?: { rows: { label: string; values: (number | null)[] }[] } };
    const r2 = out.fit?.rows.find((r) => r.label === "R squared")?.values[0];
    ok(!out.error, `run error: ${out.error ?? ""}`);
    ok(relClose(r2, 6 / 7, 1e-9), `R²=${r2}`);
  });
  await check("Low108 CONTROL intercept line keeps the centered-SST guard (R² null on constant Y)", async () => {
    const out = (await runAnalysis("nonlinear-regression", xyTable([1, 2, 3], [5, 5, 5]), {
      y: "Y",
      model: "line",
    } as never)) as unknown as { error?: string; fit?: { rows: { label: string; values: (number | null)[] }[] } };
    const r2 = out.fit?.rows.find((r) => r.label === "R squared")?.values[0];
    strictEqual(r2, null);
  });

  // ── Low#109 integration: repeated-X through-origin fit runs ───────────
  await check("Low109 FIX through-origin fit on repeated X returns slope 1", async () => {
    const out = (await runAnalysis("nonlinear-regression", xyTable([2, 2, 2], [1, 2, 3]), {
      y: "Y",
      model: "line-through-origin",
    } as never)) as unknown as {
      error?: string;
      coefficients?: { term: string; estimate: number | null }[];
    };
    const slope = out.coefficients?.find((c) => c.term === "Slope")?.estimate;
    ok(!out.error, `run error: ${out.error ?? ""}`);
    ok(relClose(slope, 1, 1e-12), `slope=${slope}`);
  });

  // ── Low#112: median from original values (column/base describe) ───────
  await check("Low112 FIX describe median survives extreme scaling", async () => {
    const { groups } = await describe([{ name: "A", values: [-1e308, 1e-100, 1e308] }]);
    strictEqual(groups[0]?.median, 1e-100);
  });
  await check("Low112 CONTROL ordinary median unchanged", async () => {
    const { groups } = await describe([{ name: "A", values: [1, 2, 100] }]);
    strictEqual(groups[0]?.median, 2);
  });

  disconnectR();
  server.close();
  console.log(`\nplane14/b: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
};

void main();
