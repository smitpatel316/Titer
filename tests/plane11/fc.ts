// Lane FC pins (Round 11 Step 5, stats cluster): one named check per assigned
// CodeRabbit finding, each FAILing on origin/main (bbd22e0d) and PASSing on
// the fix branch. Known-value oracles are the bot probes' hand values.
// Run: node --import tsx tests/plane11/fc.ts   (boots the real WebR engine
// once, like tests/reference.ts; exit code 1 while any check fails.)
/// <reference types="node" />
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { runAnalysis } from "../../src/stats";
import { pairKey } from "../../src/lib/columns";
import { readTable } from "../../src/lib/dataset";
import { newGroupedTable } from "../../src/views/tables/table-data";
import { runMixedModel } from "../../src/stats/column/mixed-model";
import { tableTextRows, tableToXlsx } from "../../src/store/mcp-export";
import { exportGatingMl, importGatingMl } from "../../src/flow/gating";
import { applyTransformValue, resolveTransform } from "../../src/flow/transforms";
import { transformTable } from "../../src/lib/transform";
import { makeInitialState, reducer, type ProjectNode } from "../../src/store/use-project-store";
import { connectR, disconnectR, setPackageRepo, startR } from "../../src/stats/webr";
import type { FlowSampleRef } from "../../src/flow/sample";
import type { TableData } from "../../src/store/types";

let failures = 0;
const check = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "✓" : "✗"} ${name}${cond || !detail ? "" : ` — ${detail}`}`);
  if (!cond) failures++;
};
const relClose = (a: number | null | undefined, want: number, tol = 1e-9): boolean =>
  a != null && Number.isFinite(a) && (want === 0 ? a === 0 : Math.abs(a / want - 1) <= tol);
const table = (columns: string[], rows: string[][], extra: Partial<TableData> = {}): TableData => ({
  columns,
  rows: rows.map((row) => row.map((cell) => (cell === "" ? null : cell))),
  ...extra,
});

// ── FC-84 spread-Max (PR84 r4923225545): mixed-model yScale without spread ──
// 55,001 subjects x 3 columns = 165,003 responses: Math.max(...165k) throws
// RangeError on Node 26 (limit between 100k and 150k). The WebR evaluator is
// stubbed (connectR) so the pin measures the TS-side max, not a 165k-row fit;
// the stub is dropped before the real engine boots.
{
  const rows: string[][] = [];
  for (let i = 0; i < 55001; i++) rows.push(["", String(10 + (i % 7)), String(11 + (i % 5)), String(12 + (i % 3))]);
  const big = table(["Title", "T0", "T1", "T2"], rows);
  connectR(async () => ({
    F: 4.2, dfn: 2, dfd: 100, p: 0.04, sb: 1, se: 0.5, lr: 3, lrp: 0.2, legacy: 0,
    mean_0: 10, mean_1: 11, mean_2: 12,
  }));
  try {
    const out = await runMixedModel(readTable(big).columns, { posthoc: "none" } as never);
    const f = "error" in out ? undefined : out.stats.find((s) => s.label === "F")?.value;
    check("FC-84 spread-Max: 165k responses fit without RangeError", !("error" in out) && f === 4.2,
      `"error" in out=${"error" in out} F=${f}`);
  } catch (e) {
    check("FC-84 spread-Max: 165k responses fit without RangeError", false, String(e));
  } finally {
    disconnectR();
  }
}

// ── Engine boot (repo server + WebR), as in tests/reference.ts ─────────────
const REPO_DIR = resolve(fileURLToPath(new URL("../../webr-repo/", import.meta.url)));
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
  const file = resolve(REPO_DIR, path);
  if (!path || !file.startsWith(REPO_DIR) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { "Content-Type": "text/plain" }); res.end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
setPackageRepo(`http://127.0.0.1:${(server.address() as { port: number }).port}`, { allowCdnFallback: false });
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

// ── FC-47 compared-selection (PR47 r4921391780) ─────────────────────────────
{
  const groupedFC = table(
    ["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3", "C:Y1", "C:Y2", "C:Y3"],
    [
      ["Day 1", "10", "11", "12", "14", "15", "13", "9", "10", "11"],
      ["Day 2", "12", "13", "14", "18", "19", "17", "10", "11", "12"],
      ["Day 3", "15", "14", "16", "22", "24", "21", "11", "12", "13"],
    ],
    { groups: 3, replicates: 3 },
  );
  const all = await runAnalysis("two-way-anova", groupedFC, {
    design: "ordinary", posthoc: "sidak", posthocTarget: "groups",
  });
  const sel = await runAnalysis("two-way-anova", groupedFC, {
    design: "ordinary", posthoc: "sidak", posthocTarget: "groups",
    compared: [pairKey("A", "B")],
  } as never);
  const selCount = "error" in sel ? -1 : (sel.comparisons?.length ?? -1);
  check("FC-47 compared: two-way sidak honours the A-B selection (3 comparisons, not 9)",
    selCount === 3, `count=${selCount} error=${"error" in sel ? sel.error : ""}`);
  const selP = "error" in sel ? null : sel.comparisons?.[0]?.p;
  const allP = "error" in all ? null : all.comparisons?.find((c) => c.group1.startsWith("A") && c.group2.startsWith("B"))?.p;
  check("FC-47 compared: selected pair corrected over m=1 only (P below the m=3 P)",
    selP != null && allP != null && selP < allP, `selP=${selP} allP=${allP}`);
  const tukeySel = await runAnalysis("two-way-anova", groupedFC, {
    design: "ordinary", posthoc: "tukey", posthocTarget: "groups",
    compared: [pairKey("A", "B")],
  } as never);
  check("FC-47 compared: tukey + selection refused, never widened",
    "error" in tukeySel && /Selected comparisons/.test(tukeySel.error),
    `"error" in out=${"error" in tukeySel}`);
}

// ── FC-65 orphan fits (PR65 r4923043190): transformed-table child fits ──────
{
  const srcData: TableData = {
    columns: ["Title", "Y1", "Y2"],
    rows: [["r1", "10", "100"], ["r2", "20", "200"]],
  };
  const tfData = transformTable(srcData, "column", { from: "t1", kind: "log10" });
  const sentinel = (tag: string) => ({ tag }) as unknown as ProjectNode["cachedResult"];
  let s = makeInitialState();
  const create = (node: ProjectNode) => { s = reducer(s, { type: "create", node }); };
  create({ id: "t1", type: "table", name: "Src", parentId: null, tableType: "column", data: srcData } as ProjectNode);
  create({ id: "t2", type: "table", name: "Log", parentId: null, tableType: "column", data: tfData, transform: { from: "t1", kind: "log10" } } as ProjectNode);
  create({ id: "t3", type: "table", name: "LogFrozen", parentId: null, tableType: "column", data: tfData, frozen: true, transform: { from: "t1", kind: "log10" } } as unknown as ProjectNode);
  create({ id: "a1", type: "analysis", name: "Direct", parentId: "t1", analysisType: "linear-regression", analysisParams: { yColumn: 1 }, cachedResult: sentinel("a1") } as unknown as ProjectNode);
  create({ id: "a2", type: "analysis", name: "Transformed", parentId: "t2", analysisType: "linear-regression", analysisParams: { yColumn: 1 }, cachedResult: sentinel("a2") } as unknown as ProjectNode);
  create({ id: "a3", type: "analysis", name: "FrozenChild", parentId: "t3", analysisType: "linear-regression", analysisParams: { yColumn: 1 }, cachedResult: sentinel("a3") } as unknown as ProjectNode);
  s = reducer(s, {
    type: "updateTable", id: "t1", label: "pin",
    data: { columns: ["Title", "Y2"], rows: [["r1", "100"], ["r2", "200"]] },
    move: { deleted: [{ index: 2, name: "Y1" }] },
  });
  const a2 = s.nodes["a2"]!;
  check("FC-65 orphan: transformed-table child fit orphaned with frozen result kept",
    a2.orphaned === true && a2.parentId === null && (a2.cachedResult as unknown as { tag: string }).tag === "a2",
    `orphaned=${a2.orphaned} parentId=${a2.parentId} cached=${JSON.stringify(a2.cachedResult)}`);
  const a3 = s.nodes["a3"]!;
  check("FC-65 orphan: frozen transformed table's fit untouched",
    a3.orphaned !== true && a3.parentId === "t3", `orphaned=${a3.orphaned} parentId=${a3.parentId}`);
  check("FC-65 orphan: direct child fit still orphaned (control)",
    s.nodes["a1"]!.orphaned === true, `orphaned=${s.nodes["a1"]!.orphaned}`);
}

// ── FC-79 tie-unit (PR79 r4924244327 cox-ph; r4924244337 survfit) ───────────
{
  const coxRows = (scale: number): string[][] =>
    [1e-9, 2e-9, 3e-9, 1e-4].map((t, i) => ["", String(t * scale), "1", String(i % 2 === 0 ? 0 : 1)]);
  const params = { time: "Time", status: "Status", covariates: ["X"] };
  const mk = (scale: number) => table(["Title", "Time", "Status", "X"], coxRows(scale));
  const o1 = await runAnalysis("cox-proportional-hazards", mk(1), params);
  const o2 = await runAnalysis("cox-proportional-hazards", mk(0.1), params);
  const b1 = "error" in o1 ? null : o1.coefficients?.[0]?.estimate;
  const b2 = "error" in o2 ? null : o2.coefficients?.[0]?.estimate;
  // Probe oracle (WebR survival coxph on the max-scaled times): -0.9406136417363371 in both units.
  check("FC-79 cox-ph: same fit in both time units (unit-invariant ties)",
    relClose(b1, -0.9406136417363371) && relClose(b2, -0.9406136417363371),
    `b1=${b1} b2=${b2} err=${"error" in o1 ? o1.error : ""}/${"error" in o2 ? o2.error : ""}`);
}
{
  const t = table(["Title", "Days", "A", "B"], [
    ["", "1", "1", ""],
    ["", "3", "1", ""],
    ["", "5", "1", ""],
    ["", "2", "", "1"],
    ["", "4", "", "1"],
    ["", "100000000", "", "1"],
  ]);
  const o = await runAnalysis("survival", t, {});
  const med = "error" in o ? [] : (o.survivalGroups ?? []).map((g) => g.median);
  check("FC-79 survfit: mixed-scale medians preserved (3 and 4, not 1 and 1)",
    med.length === 2 && relClose(med[0], 3) && relClose(med[1], 4),
    `medians=${JSON.stringify(med)} err=${"error" in o ? o.error : ""}`);
}

// ── FC-80 Spearman scaling (PR80 r4923157434) ───────────────────────────────
{
  const xyT = table(["Title", "X", "Y1"], [
    ["", "1e-300", "1"],
    ["", "2e-300", "2"],
    ["", "3e-300", "3"],
    ["", "1e300", "4"],
  ]);
  for (const method of ["spearman", "kendall"] as const) {
    const o = await runAnalysis("correlation", xyT, { method, mode: "x-vs-every-y" });
    const r = "error" in o ? null : o.correlations?.[0]?.r;
    check(`FC-80 ${method}: extreme-spread ranks unscaled (r = 1, not ~0.775)`,
      relClose(r, 1, 1e-12), `r=${r} err=${"error" in o ? o.error : ""}`);
  }
  const mv = table(["Title", "A", "B"], [
    ["", "1e-300", "1"],
    ["", "2e-300", "2"],
    ["", "3e-300", "3"],
    ["", "1e300", "4"],
  ]);
  const m = await runAnalysis("correlation-matrix", mv, { method: "spearman" });
  const mr = "error" in m ? null : m.matrix?.r?.[0]?.[1];
  check("FC-80 spearman matrix: extreme-spread ranks unscaled (r = 1)",
    relClose(mr, 1, 1e-12), `r=${mr} err=${"error" in m ? (m as { error: string }).error : ""}`);
}

// ── FC-84 zero-MSE (PR84 r4923225555): restored MSE rounding to 0 ───────────
{
  const tiny3 = table(
    ["Title", "Placebo:Y1", "Placebo:Y2", "Drug:Y1", "Drug:Y2"],
    [
      ["Day 1", "0", "2e-162", "1e-160", "1.02e-160"],
      ["Day 2", "0", "2e-162", "1e-160", "1.02e-160"],
      ["Day 1", "0", "2e-162", "1e-160", "1.02e-160"],
      ["Day 2", "0", "2e-162", "1e-160", "1.02e-160"],
    ],
    { groups: 2, replicates: 2, rowGroups: [{ name: "WT", count: 2 }, { name: "KO", count: 2 }] },
  );
  const o = await runAnalysis("three-way-anova", tiny3, { posthoc: "bonferroni", posthocTerm: "A" });
  const c0 = "error" in o ? undefined : o.comparisons?.[0];
  check("FC-84 zero-MSE three-way: scaled MSE used (finite P, diff -1e-160)",
    c0 != null && relClose(c0.diff, -1e-160) && c0.p != null && c0.p > 0 && c0.p <= 1,
    `diff=${c0?.diff} p=${c0?.p} err=${"error" in o ? o.error : ""}`);
}
{
  const tinyMv = table(["Title", "Response", "A"], [
    ["", "0", "first"], ["", "2e-162", "first"], ["", "0", "first"], ["", "2e-162", "first"],
    ["", "1e-160", "second"], ["", "1.02e-160", "second"], ["", "1e-160", "second"], ["", "1.02e-160", "second"],
  ]);
  const o = await runAnalysis("multifactor-anova", tinyMv, {
    response: "Response", factors: ["A"], posthoc: "bonferroni", posthocTerm: "A",
  });
  const c0 = "error" in o ? undefined : o.comparisons?.[0];
  check("FC-84 zero-MSE multifactor: scaled MSE used (finite P, diff -1e-160)",
    c0 != null && relClose(c0.diff, -1e-160) && c0.p != null && c0.p > 0 && c0.p <= 1,
    `diff=${c0?.diff} p=${c0?.p} err=${"error" in o ? o.error : ""}`);
}
{
  const tiny2 = table(
    ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
    [
      ["Day 1", "0", "2e-162", "1e-160", "1.02e-160"],
      ["Day 2", "0", "2e-162", "1e-160", "1.02e-160"],
    ],
    { groups: 2, replicates: 2 },
  );
  const o = await runAnalysis("two-way-anova", tiny2, {
    design: "ordinary", posthoc: "bonferroni", posthocTarget: "groups",
  });
  const c0 = "error" in o ? undefined : o.comparisons?.[0];
  check("FC-84 zero-MSE two-way: scaled MSE used (finite P, diff -1e-160)",
    c0 != null && relClose(c0.diff, -1e-160) && c0.p != null && c0.p > 0 && c0.p <= 1,
    `diff=${c0?.diff} p=${c0?.p} err=${"error" in o ? o.error : ""}`);
}

// ── FC-84 anova-shift (PR84 r4923689288): summary contrasts at sc=1 ─────────
{
  const summ: TableData = {
    ...newGroupedTable(3, 3, ["Title"], "sd"),
    rows: [["r1", "1", "0.1", "10", "2", "0.1", "10", "1e20", "1e20", "10"]],
  };
  const o = await runAnalysis("anova", summ, { posthoc: "games-howell", equalSd: false });
  const c0 = "error" in o ? undefined : o.comparisons?.find((c) => c.group1 === "A" && c.group2 === "B");
  // Hand values: diff = 1-2 = -1; GH t = -1/sqrt(0.01/10+0.01/10) = -22.3607, df 18 → P ≪ 1e-9.
  check("FC-84 anova-shift: A-B contrast preserved (diff -1, tiny P, not 0/1)",
    c0 != null && relClose(c0.diff, -1) && c0.p != null && c0.p < 1e-9,
    `diff=${c0?.diff} p=${c0?.p} err=${"error" in o ? o.error : ""}`);
}

// ── FC-84 uncentered fallback (PR84 r4923689309): origin before scaling ────
{
  const c = 2 ** 600;
  const u = 2 ** 548;
  const row = (day: string) => [day, String(c), String(c + u), String(c + 4 * u), String(c + 5 * u)];
  const t = table(
    ["Title", "Placebo:Y1", "Placebo:Y2", "Drug:Y1", "Drug:Y2"],
    [row("Day 1"), row("Day 2"), row("Day 1"), row("Day 2")],
    { groups: 2, replicates: 2, rowGroups: [{ name: "WT", count: 2 }, { name: "KO", count: 2 }] },
  );
  const o = await runAnalysis("three-way-anova", t, { posthoc: "bonferroni", posthocTerm: "A" });
  const c0 = "error" in o ? undefined : o.comparisons?.[0];
  check("FC-84 uncentered fallback: centered diff restored (-4u, not -4.125u)",
    c0 != null && relClose(c0.diff, -4 * u), `diff=${c0?.diff} want=${-4 * u} err=${"error" in o ? o.error : ""}`);
}

// ── FC-84 origin (PR84 r4923689324): multifactor vi[0] erasure ──────────────
{
  const t = table(["Title", "Response", "A"], [
    ["", "-1e90", "first"], ["", "1e90", "first"], ["", "-1e90", "first"], ["", "1e90", "first"],
    ["", "1", "second"], ["", "3", "second"], ["", "1", "second"], ["", "3", "second"],
  ]);
  const o = await runAnalysis("multifactor-anova", t, {
    response: "Response", factors: ["A"], posthoc: "bonferroni", posthocTerm: "A",
  });
  const c0 = "error" in o ? undefined : o.comparisons?.[0];
  check("FC-84 origin: far-group diff preserved (-2, not 0)",
    c0 != null && c0.diff != null && Math.abs(c0.diff + 2) < 1e-9,
    `diff=${c0?.diff} err=${"error" in o ? o.error : ""}`);
}

// ── FC-70 e0 + row-title (PR70 r4922821888, r4922821893) ────────────────────
{
  const data: TableData = {
    columns: ["Title", "A"],
    rows: [["1.234", "01.234"], ["2.345", "1.234"]],
  };
  const rows = tableTextRows(data, ",");
  check("FC-70 row-title: numeric-looking titles keep their text on comma export",
    rows[0][0] === "1.234" && rows[1][0] === "2.345", JSON.stringify(rows.map((r) => r[0])));
  check("FC-70 e0 (text): data cells keep the e0 disambiguation for the text importer",
    rows[0][1] === "01,234e0" && rows[1][1] === "1,234e0", JSON.stringify(rows.map((r) => r[1])));
  const bytes = await tableToXlsx(data, "T", ",");
  const zip = await JSZip.loadAsync(bytes);
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  check("FC-70 e0 (xlsx): no e0 suffix inside XLSX text cells (01,234 shows clean)",
    sheet.includes("01,234") && !sheet.includes("01,234e0") && !sheet.includes("1,234e0"),
    sheet.slice(0, 400));
  check("FC-70 row-title (xlsx): titles written as their text, not numbers",
    sheet.includes("1.234") && sheet.includes("2.345"), sheet.slice(0, 400));
}

// ── FC-44 Gating-ML export validity (PR44 cluster) ──────────────────────────
const GATING_OPEN =
  `<gating:Gating-ML xmlns:gating="http://www.isac-net.org/std/Gating-ML/v2.0/gating" ` +
  `xmlns:transforms="http://www.isac-net.org/std/Gating-ML/v2.0/transformations" ` +
  `xmlns:data-type="http://www.isac-net.org/std/Gating-ML/v2.0/datatypes" ` +
  `xmlns:titer="https://titer.example/flow">`;
const rangeGate = (id: string, extra: string, lo: string, hi: string, dimName = "FL1", extraAttrs = "") =>
  `<gating:RectangleGate gating:id="${id}"${extra}>` +
  `<gating:dimension gating:compensation-ref="uncompensated"${extraAttrs} gating:min="${lo}" gating:max="${hi}">` +
  `<data-type:fcs-dimension data-type:name="${dimName}"/></gating:dimension></gating:RectangleGate>`;
{
  const sample: FlowSampleRef = {
    sampleId: "s1", sourcePath: "f.fcs", sourceKind: "fcs", name: "S", eventCount: 10,
    parameters: [{ name: "FL1" }] as unknown as FlowSampleRef["parameters"],
    compensation: { fluorochromes: ["FL1"], spillover: [[1]], source: "file", applied: true },
    gating: { populations: [
      { id: "root", name: "All events", parentId: null },
      { id: "a", name: "A", parentId: "root", predicate: { kind: "range", param: "FL1", min: 0, max: 1 } },
      { id: "mid", name: "Mid", parentId: "root" },
      { id: "b", name: "B", parentId: "a", predicate: { kind: "range", param: "FL1", min: 0, max: 2 } },
      { id: "c", name: "C", parentId: "mid", predicate: { kind: "range", param: "FL1", min: 0, max: 3 } },
    ] },
  };
  const xml = exportGatingMl(sample);
  const namesIn = (seg: string) => [...seg.matchAll(/data-type:name="([^"]+)"/g)].map((m) => m[1]);
  const fluorSeg = xml.match(/<transforms:fluorochromes>(.*?)<\/transforms:fluorochromes>/)?.[1] ?? "";
  const detSeg = xml.match(/<transforms:detectors>(.*?)<\/transforms:detectors>/)?.[1] ?? "";
  const fluors = namesIn(fluorSeg);
  const dets = namesIn(detSeg);
  check("FC-44 disjoint names: fluorochrome aliases disjoint from detectors",
    fluors.length === 1 && dets.length === 1 && dets[0] === "FL1" && fluors[0] !== "FL1" && fluors[0] === "FL1_fluor",
    `fluors=${JSON.stringify(fluors)} dets=${JSON.stringify(dets)}`);
  check("FC-44 disjoint names: compensated dimension names the alias",
    /<gating:dimension[^>]*><data-type:fcs-dimension data-type:name="FL1_fluor"\/>/.test(xml), "");
  const gateAttrs = (id: string) => xml.match(new RegExp(`<gating:RectangleGate[^>]*gating:id="${id}"[^>]*>`))?.[0] ?? "";
  check("FC-44 parent_id: child of predicate-less root omits parent_id (no dangling IDREF)",
    !gateAttrs("a").includes("parent_id"), gateAttrs("a"));
  check("FC-44 parent_id: nearest emitted ancestor used; emitted parent kept",
    gateAttrs("b").includes('gating:parent_id="a"') && !gateAttrs("c").includes("parent_id"),
    `${gateAttrs("b")} | ${gateAttrs("c")}`);
  check("FC-44 custom_info: titer:tree wrapped in data-type:custom_info",
    xml.includes("<data-type:custom_info><titer:tree>") && !/\n {2}<titer:tree>/.test(xml), "");
  const imp = importGatingMl(xml);
  const byId = new Map(imp.populations.map((p) => [p.id, p]));
  check("FC-44 round-trip: tree restores predicate-less parents; alias maps back to FL1",
    byId.get("root")?.name === "All events" && byId.get("a")?.parentId === "root" &&
    byId.get("c")?.parentId === "mid" && byId.get("a")?.predicate?.kind === "range" &&
    (byId.get("a")?.predicate as { param?: string })?.param === "FL1" &&
    imp.compensation.kind === "matrix" && imp.compensation.compensation.fluorochromes[0] === "FL1",
    JSON.stringify(imp.populations.map((p) => [p.id, p.parentId])));
  const legacy = xml
    .replace("<data-type:custom_info><titer:tree>", "<titer:tree>")
    .replace("</titer:tree></data-type:custom_info>", "</titer:tree>");
  const impLegacy = importGatingMl(legacy);
  check("FC-44 custom_info: legacy bare titer:tree still imports",
    impLegacy.populations.some((p) => p.id === "mid" && p.parentId === "root"), "");
}
{
  const flinXml = `${GATING_OPEN}
<transforms:transformation transforms:id="lin1"><transforms:flin transforms:T="100" transforms:A="0" transforms:boundMax="1"/></transforms:transformation>
${rangeGate("g1", "", "0.9", "1.1", "FL1", ' gating:transformation-ref="lin1"')}
</gating:Gating-ML>`;
  const imp = importGatingMl(flinXml);
  const ref = imp.transforms.find((t) => t.parameter === "FL1");
  const y200 = ref ? applyTransformValue(resolveTransform(ref.kind, ref.params), 200) : null;
  check("FC-44 flin bounds: boundMax preserved and clamps (200 -> 1, not 2)",
    ref?.params.boundMax === 1 && relClose(y200, 1), `params=${JSON.stringify(ref?.params)} y200=${y200}`);
}
{
  const flogXml = `${GATING_OPEN}
<transforms:transformation transforms:id="log1"><transforms:flog transforms:T="100" transforms:M="2"/></transforms:transformation>
<gating:RectangleGate gating:id="g1"><gating:dimension gating:compensation-ref="uncompensated" gating:transformation-ref="log1" gating:min="-1" gating:max="0"><data-type:fcs-dimension data-type:name="FL1"/></gating:dimension></gating:RectangleGate>
</gating:Gating-ML>`;
  const imp = importGatingMl(flogXml);
  const ref = imp.transforms.find((t) => t.parameter === "FL1");
  const y = ref ? applyTransformValue(resolveTransform(ref.kind, ref.params), 0.1) : null;
  check("FC-44 flog negative: standard mapping preserved (0.1 -> -0.5, not floor 0)",
    ref != null && y != null && Math.abs(y + 0.5) < 1e-12, `y=${y} params=${JSON.stringify(ref?.params)}`);
}
{
  const invXml = `${GATING_OPEN}
<transforms:spectrumMatrix transforms:id="comp1" transforms:matrix-inverted-already="true"><transforms:fluorochromes><data-type:fcs-dimension data-type:name="FL1"/></transforms:fluorochromes><transforms:detectors><data-type:fcs-dimension data-type:name="FL1"/></transforms:detectors><transforms:spectrum><transforms:coefficient transforms:value="2"/></transforms:spectrum></transforms:spectrumMatrix>
<gating:RectangleGate gating:id="g1"><gating:dimension gating:compensation-ref="comp1" gating:min="0" gating:max="10"><data-type:fcs-dimension data-type:name="FL1"/></gating:dimension></gating:RectangleGate>
</gating:Gating-ML>`;
  const imp = importGatingMl(invXml);
  const spill = imp.compensation.kind === "matrix" ? imp.compensation.compensation.spillover : null;
  check("FC-44 inverted matrix: already-inverted coefficient un-inverted to spillover (2 -> 0.5)",
    spill != null && relClose(spill[0][0], 0.5, 1e-12), `spillover=${JSON.stringify(spill)}`);
  const plainXml = invXml.replace(' transforms:matrix-inverted-already="true"', "");
  const impPlain = importGatingMl(plainXml);
  const spillPlain = impPlain.compensation.kind === "matrix" ? impPlain.compensation.compensation.spillover : null;
  check("FC-44 inverted matrix: ordinary spillover unchanged (control)",
    spillPlain != null && spillPlain[0][0] === 2, `spillover=${JSON.stringify(spillPlain)}`);
}

server.close();
console.log(failures ? `\n${failures} FC pin(s) FAILED` : "\nAll FC pins passed.");
process.exit(failures ? 1 : 0);
