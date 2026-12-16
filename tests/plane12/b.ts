/// <reference types="node" />
// Lane B (store/project-file/data-integrity) CodeRabbit pins, Round 12.
// Run: node --import tsx tests/plane12/b.ts
// Each FIX pin FAILS on origin/main (bbd22e0d) and passes on the lane head;
// CONTROL pins pass on both (ordinary behavior must not move).
// Med#55 reload/regroup, Med#56 clipboard budget, Med#28 figure-view stale
// panels (source invariant — the component needs a DOM), Low#8 ReDoS timing,
// Low#50 POSIX backslash, Low#51 SVG well-formedness, Low#79 transpose cap,
// Low#82 MCP key normalization, Low#90 sheetName XML strip, Low#94 strict
// background keys, Low#167 empty-name cap warnings, Low#178 applyLayout
// unify propagation (source invariant — reducer is not exported), Low#213
// scale-bar clear, Low#237/#238 integer entry, Low#239 nested suffixes,
// Low#245 workflow-host settle, Low#257 materialized XY headers, Low#260
// cross-table logistic links, Low#278 copy guidance, Low#283/#303 hex
// colours, Low#335 drawing size validation.
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import {
  linkedImageMimeForBytes,
  linkedRefFor,
  pathBasename,
  resolveLinkedPath,
} from "../../src/lib/linked-image";
import { materializeNormalized } from "../../src/lib/materialize-result";
import { buildTableData } from "../../src/store/mcp-dispatch-types";
import {
  executeAddDrawingObject,
  executeUpdateGraph,
  type GraphJobDeps,
} from "../../src/store/mcp-graphs";
import { csvField, executeCopyTable, sheetName } from "../../src/store/mcp-export";
import { createProductionWorkflowHost } from "../../src/store/workflow-host";
import type { ProjectNode, TableData } from "../../src/store/types";
import {
  canTransposeTable,
  checkTableCompatibility,
  integerBlockProblems,
  isIntegralEntry,
  parseClipboardHTML,
  parseTiterCellsFull,
  regroupTable,
} from "../../src/views/tables/table-data";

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
const throws = (fn: () => unknown, sub?: string) => {
  try {
    fn();
  } catch (e) {
    if (sub && !String(e).includes(sub)) throw new Error(`threw without "${sub}": ${e}`);
    return;
  }
  throw new Error("did not throw");
};

const roundTrip = (data: TableData, tableType: ProjectNode["tableType"] = "column") => {
  const node: ProjectNode = { id: "t1", type: "table", name: "T", parentId: null, tableType, data };
  const text = serializeProjectFile({ nodes: { t1: node }, rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1" });
  const read = parseProjectFile(JSON.parse(text));
  if ("error" in read) throw new Error(read.error);
  return (read.project.nodes["t1"] as ProjectNode).data!;
};

const groupedSummaryRenamed: TableData = {
  columns: ["Title", "A:Average", "A:SD", "A:N"],
  groups: 1,
  replicates: 3,
  summaryFormat: "mean-sd-n",
  rows: [["r1", "15", "7.07", "2"]],
};

const main = async () => {
  // ── Med#55: summary format survives rename + reload ──────────────────
  await check("Med55 FIX summaryFormat survives subcolumn rename across reload", () => {
    const back = roundTrip(groupedSummaryRenamed, "grouped");
    strictEqual(back.summaryFormat, "mean-sd-n");
    strictEqual(back.columns[1], "A:Average");
  });
  await check("Med55 FIX regroup keeps renamed suffix and its values", () => {
    const out = regroupTable(groupedSummaryRenamed, 2, 3);
    ok(out.columns.includes("A:Average"), out.columns.join(","));
    strictEqual(out.rows[0][1], "15");
  });
  await check("Med55 CONTROL plain summary table reloads unchanged", () => {
    const plain: TableData = { ...groupedSummaryRenamed, columns: ["Title", "A:Mean", "A:SD", "A:N"] };
    const back = roundTrip(plain, "grouped");
    strictEqual(back.summaryFormat, "mean-sd-n");
    deepStrictEqual(back.columns, plain.columns);
  });

  // ── Med#56: cumulative expanded-cell budget ──────────────────────────
  await check("Med56 FIX oversized colspan/rowspan expansion refused ([])", () => {
    const cells = Array.from({ length: 10 }, () => `<td colspan="1000" rowspan="1000">x</td>`).join("");
    const html = `<table><tr>${cells}</tr></table>`;
    deepStrictEqual(parseClipboardHTML(html, false), []);
  });
  await check("Med56 CONTROL ordinary merged paste still expands", () => {
    const html = `<table><tr><td colspan="2">head</td><td>3</td></tr><tr><td>1</td><td>2</td><td>4</td></tr></table>`;
    deepStrictEqual(parseClipboardHTML(html, false), [
      ["head", null, "3"],
      ["1", "2", "4"],
    ]);
  });

  // ── Low#237/#238: integer entry precision + whitespace blanks ────────
  await check("Low237 FIX isIntegralEntry rejects 1e-324 and 1.0000000000000001", () => {
    strictEqual(isIntegralEntry("1e-324"), false);
    strictEqual(isIntegralEntry("1.0000000000000001"), false);
    strictEqual(isIntegralEntry("1.5"), false);
  });
  await check("Low237 CONTROL exact whole forms stay valid", () => {
    strictEqual(isIntegralEntry("1.0"), true);
    strictEqual(isIntegralEntry("1e3"), true);
    strictEqual(isIntegralEntry("-25"), true);
    strictEqual(isIntegralEntry("-2.5e1"), true);
    strictEqual(isIntegralEntry("0x10"), false);
  });
  await check("Low238 FIX whitespace-only blank is not an integer problem", () => {
    const data: TableData = { columns: ["Title", "A"], rows: [["r", "1"]], integerColumns: { A: true } };
    deepStrictEqual(integerBlockProblems(data, 0, 1, [["  "]]), []);
  });

  // ── Low#239: nested summary suffixes are standard ────────────────────
  await check("Low239 FIX nested Mean/SD/N titles not flagged nonstandard", () => {
    const nested: TableData = {
      columns: ["Title", "A:S1:Mean", "A:S1:SD", "A:S1:N"],
      groups: 1,
      subgroups: 1,
      replicates: 3,
      summaryFormat: "mean-sd-n",
      rows: [["r1", "15", "7", "2"]],
    };
    const codes = checkTableCompatibility(nested, "column", "T").map((f) => f.code);
    ok(!codes.includes("nonstandard-subcolumn-title"), codes.join(","));
  });

  // ── Low#79: transpose height cap both ways ───────────────────────────
  await check("Low79 FIX 257-data-column table cannot transpose", () => {
    const wide: TableData = {
      columns: ["Title", ...Array.from({ length: 257 }, (_, i) => `Y${i + 1}`)],
      rows: [["r1", ...Array.from({ length: 257 }, () => "1")]],
    };
    strictEqual(canTransposeTable(wide, "column"), false);
  });
  await check("Low79 CONTROL 256-data-column table can transpose (reversible)", () => {
    const wide: TableData = {
      columns: ["Title", ...Array.from({ length: 256 }, (_, i) => `Y${i + 1}`)],
      rows: [["r1", ...Array.from({ length: 256 }, () => "1")]],
    };
    strictEqual(canTransposeTable(wide, "column"), true);
  });

  // ── Low#94: strict background keys in v2 payloads ────────────────────
  await check("Low94 FIX malformed background keys refuse the payload", () => {
    strictEqual(parseTiterCellsFull(JSON.stringify({ v: 2, cells: [["10"]], backgrounds: { "0,0,1": "red" } })), null);
    strictEqual(parseTiterCellsFull(JSON.stringify({ v: 2, cells: [["10"]], backgrounds: { "00,0": "red" } })), null);
  });
  await check("Low94 CONTROL canonical background key parses", () => {
    const parsed = parseTiterCellsFull(JSON.stringify({ v: 2, cells: [["10"]], backgrounds: { "0,0": "red" } }));
    strictEqual(parsed?.marks.backgrounds["0,0"], "red");
  });

  // ── Low#8: numeric check has no overlapping digit repetitions ────────
  await check("Low8 FIX csvField rejects 40k-digit non-number fast", () => {
    const cell = `-${"1".repeat(40_000)}x`;
    const t0 = Date.now();
    const out = csvField(cell);
    const dt = Date.now() - t0;
    ok(out.startsWith("'"), "formula-neutralised");
    ok(dt < 1000, `${dt}ms`);
  });
  await check("Low8 CONTROL plain numbers pass through csvField", () => {
    strictEqual(csvField("-1.5"), "-1.5");
    strictEqual(csvField("-2e3"), "-2e3");
  });

  // ── Low#90: sheetName strips invalid XML chars before truncating ────
  await check("Low90 FIX sheetName strips control chars before the 31-unit cut", () => {
    const name = sheetName("\u0001A".repeat(30) + "😀");
    ok(name.length > 0 && name.length <= 31, JSON.stringify(name));
    ok(![...name].some((ch) => ch.charCodeAt(0) < 0x20), "no control chars");
    strictEqual(name, "A".repeat(30));
  });

  // ── Low#82: MCP builder normalizes coordinate keys ───────────────────
  await check("Low82 FIX buildTableData normalizes 00,01 keys to 0,1", () => {
    const job = { job_id: "j", project_id: "p1", action: "write-table", args: {}, status: "queued" } as never;
    const data = buildTableData(job, "column", ["Title", "A"], [["r", "1"]], undefined, ["00,01"], undefined, {
      "00,01": "yellow",
    });
    deepStrictEqual(data.excluded, ["0,1"]);
    strictEqual(data.cellBackgrounds?.["0,1"], "yellow");
  });

  // ── Low#50: POSIX backslash is a literal filename character ──────────
  await check("Low50 FIX POSIX gel\\x.png keeps one segment end-to-end", () => {
    const { ref, absolute } = linkedRefFor("/lab/p.hlx", "/lab/gel\\x.png");
    strictEqual(absolute, false);
    strictEqual(ref.path, "gel\\x.png");
    strictEqual(resolveLinkedPath("/lab/p.hlx", ref), "/lab/gel\\x.png");
    strictEqual(pathBasename("/lab/gel\\x.png"), "gel\\x.png");
  });
  await check("Low50 CONTROL Windows drive paths still split on backslash", () => {
    const { ref } = linkedRefFor("C:\\lab\\p.hlx", "C:\\lab\\gel.png");
    strictEqual(ref.path, "gel.png");
  });

  // ── Low#51: malformed SVG rejected ───────────────────────────────────
  await check("Low51 FIX mismatched-tag SVG is rejected", () => {
    const bad = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>`);
    throws(() => linkedImageMimeForBytes("x.svg", bad));
  });
  await check("Low51 CONTROL well-formed SVG (incl. self-closing) accepted", () => {
    const good = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>`);
    strictEqual(linkedImageMimeForBytes("x.svg", good), "image/svg+xml");
    const prolog = new TextEncoder().encode(`<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>`);
    strictEqual(linkedImageMimeForBytes("x.svg", prolog), "image/svg+xml");
  });

  // ── Low#167: cap omissions reported for empty-named graphs ───────────
  await check("Low167 ALREADY-FIXED drawings/ref-line cap cuts warned for empty-named graph", () => {
    const table: ProjectNode = {
      id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
      data: { columns: ["Title", "A"], rows: [["r", "1"]] },
    };
    const graph: ProjectNode = {
      id: "g1", type: "graph", name: "", parentId: "t1", graphType: "column-scatter",
      graphOptions: {
        drawings: Array.from({ length: 201 }, () => ({ kind: "rect", x0: 0, y0: 0, x1: 1, y1: 1 })),
        refLines: Array.from({ length: 11 }, (_, i) => ({ value: i, dash: "dash", width: 1 })),
      },
    } as never;
    const text = serializeProjectFile({ nodes: { t1: table, g1: graph }, rootOrder: ["t1"], childOrder: { t1: ["g1"] }, activeNodeId: "t1" });
    const read = parseProjectFile(JSON.parse(text));
    if ("error" in read) throw new Error(read.error);
    const msgs = read.issues.map((i) => i.message).join("\n");
    ok(/drawing/.test(msgs) && /left out/.test(msgs), msgs || "(no issues)");
    ok(/reference/.test(msgs), msgs || "(no issues)");
  });

  // ── MCP graph update helpers (Low#213/#260/#283/#303) ────────────────
  const graphState = (extraNodes: Record<string, unknown> = {}, graphOptions: Record<string, unknown> = {}) => {
    const nodes: Record<string, unknown> = {
      t1: { id: "t1", type: "table", name: "T1", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r", "1"]] } },
      t2: { id: "t2", type: "table", name: "T2", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r", "1"]] } },
      g1: { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter", graphOptions },
      ...extraNodes,
    };
    return { nodes, rootOrder: ["t1", "t2"], childOrder: { t1: ["g1"], t2: [] }, activeNodeId: "t1" } as never;
  };
  const updateDeps = (state: never, captured: { options?: Record<string, unknown> }): GraphJobDeps =>
    ({
      getState: () => state,
      updateGraph: (_id: string, options: Record<string, unknown>) => {
        captured.options = options;
      },
    }) as never;
  const updateJob = (options: unknown) =>
    ({ job_id: "j", project_id: "p1", action: "update-graph", args: { graph_id: "g1", options }, status: "queued" }) as never;

  await check("Low213 FIX xScaleBar null clears the bar", () => {
    const captured: { options?: Record<string, unknown> } = {};
    executeUpdateGraph(updateJob({ xScaleBar: null }), updateDeps(graphState({}, { xScaleBar: { length: 2 } }), captured));
    ok(!("xScaleBar" in (captured.options ?? {})), JSON.stringify(captured.options));
  });
  await check("Low213 CONTROL valid scale bar object still sets", () => {
    const captured: { options?: Record<string, unknown> } = {};
    executeUpdateGraph(updateJob({ xScaleBar: { length: 3, label: "1 cm" } }), updateDeps(graphState(), captured));
    deepStrictEqual(captured.options?.xScaleBar, { length: 3, label: "1 cm" });
  });
  await check("Low283/303 FIX non-hex colours refused (paperColor, fitColor)", () => {
    throws(() => executeUpdateGraph(updateJob({ paperColor: "red" }), updateDeps(graphState(), {})));
    throws(() => executeUpdateGraph(updateJob({ fitColor: "red" }), updateDeps(graphState(), {})));
    throws(() => executeUpdateGraph(updateJob({ plotColor: "#abc" }), updateDeps(graphState(), {})));
  });
  await check("Low283/303 CONTROL six-digit hex colours accepted unchanged", () => {
    const captured: { options?: Record<string, unknown> } = {};
    executeUpdateGraph(updateJob({ paperColor: "#a1B2c3", fitColor: "#112233" }), updateDeps(graphState(), captured));
    strictEqual(captured.options?.paperColor, "#a1B2c3");
    strictEqual(captured.options?.fitColor, "#112233");
  });
  await check("Low260 FIX cross-table multiLogistic/poisson links refused", () => {
    const other = {
      a2: { id: "a2", type: "analysis", name: "ML", parentId: "t2", analysisType: "multiple-logistic-regression", cachedResult: {} },
    };
    throws(() => executeUpdateGraph(updateJob({ multiLogisticAnalysisId: "a2" }), updateDeps(graphState(other), {})));
    throws(() => executeUpdateGraph(updateJob({ poissonAnalysisId: "a2" }), updateDeps(graphState(other), {})));
  });
  await check("Low260 CONTROL same-table logistic link accepted", () => {
    const same = {
      a1: { id: "a1", type: "analysis", name: "ML", parentId: "t1", analysisType: "multiple-logistic-regression", cachedResult: {} },
    };
    const captured: { options?: Record<string, unknown> } = {};
    executeUpdateGraph(updateJob({ multiLogisticAnalysisId: "a1" }), updateDeps(graphState(same), captured));
    strictEqual(captured.options?.multiLogisticAnalysisId, "a1");
  });

  // ── Low#335: drawing dimensions validated against the store minimum ──
  await check("Low335 FIX MCP drawing width below the 8px store minimum refused", () => {
    const deps = {
      getState: () => graphState(),
      addDrawingObject: () => undefined,
    } as never;
    const job = (object: unknown) =>
      ({ job_id: "j", project_id: "p1", action: "add-drawing-object", args: { node_id: "g1", object }, status: "queued" }) as never;
    throws(() => executeAddDrawingObject(job({ kind: "rect", x: 0, y: 0, width: 2, height: 3 }), deps));
    executeAddDrawingObject(job({ kind: "rect", x: 0, y: 0, width: 8, height: 8 }), deps);
  });

  // ── Low#278: copy-table refusal explains the GUI path ────────────────
  await check("Low278 FIX copy refusal points at the grid copy, not a retry", async () => {
    const huge = {
      id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
      data: { columns: Array.from({ length: 2001 }, (_, i) => `C${i}`), rows: Array.from({ length: 2001 }, () => []) },
    };
    const deps = {
      getState: () => ({ nodes: { t1: huge }, rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1" }),
    } as never;
    const job = { job_id: "j", project_id: "p1", action: "copy-table", args: { table_id: "t1" }, status: "queued" } as never;
    try {
      await executeCopyTable(job, deps);
      throw new Error("did not throw");
    } catch (e) {
      ok(/grid/i.test(String(e)), String(e));
    }
  });

  // ── Low#245: workflow-host settles before the rename decision ────────
  await check("Low245 FIX createAnalysis rename lands despite async commit", async () => {
    let visible = false;
    let renamed: string | undefined;
    const host = createProductionWorkflowHost({
      createTableWithData: () => "t1",
      getNode: (id: string) => {
        if (id === "t1") return { id: "t1", type: "table", name: "T", data: { columns: ["Title", "A"], rows: [] } } as never;
        return visible ? ({ id, type: "analysis", name: "Generated title" } as never) : undefined;
      },
      updateTable: () => undefined,
      createAnalysis: () => {
        setTimeout(() => {
          visible = true;
        }, 0);
        return "a1";
      },
      renameNode: (_id: string, name: string) => {
        renamed = name;
      },
      createGraph: () => "g",
      createFigure: () => "f",
      updateFigure: () => undefined,
      runAnalysis: async () => ({ error: "stub" }) as never,
    });
    await host.createAnalysis("t1", "ttest" as never, undefined as never, "My Analysis");
    strictEqual(renamed, "My Analysis");
  });

  // ── Low#257: materialized XY headers unique ──────────────────────────
  await check("Low257 FIX Y result named X does not duplicate the X header", () => {
    const m = materializeNormalized({
      column: "X",
      method: "stub",
      reference: 1,
      asPercent: false,
      referenceDescription: "",
      rows: [{ row: "r1", x: 5, original: 10, normalized: 2 }],
    });
    strictEqual(new Set(m.table.columns).size, m.table.columns.length, m.table.columns.join(","));
  });
  await check("Low257 CONTROL ordinary XY materialization unchanged", () => {
    const m = materializeNormalized({
      column: "Dose",
      method: "stub",
      reference: 1,
      asPercent: false,
      referenceDescription: "",
      rows: [{ row: "r1", x: 5, original: 10, normalized: 2 }],
    });
    deepStrictEqual(m.table.columns, ["Title", "X", "Dose"]);
  });

  // ── Low#178 + Med#28: source invariants (reducer/component not node-importable) ──
  await check("Low178 FIX applyLayout case propagates to unify peers", () => {
    const src = readFileSync(new URL("../../src/store/use-project-store.tsx", import.meta.url), "utf8");
    const at = src.indexOf('case "applyLayout":');
    ok(at >= 0, "case found");
    const body = src.slice(at, at + 1600);
    ok(body.includes("propagateUnifyStyle"), "applyLayout propagates");
  });
  await check("Med28 FIX locateImage writes latest panels matched by key", () => {
    const src = readFileSync(new URL("../../src/views/figures/figure-view.tsx", import.meta.url), "utf8");
    const at = src.indexOf("const locateImage");
    ok(at >= 0, "locateImage found");
    const body = src.slice(at, at + 1200);
    ok(!body.includes("p === panel"), "no stale identity match");
    ok(/panelsRef|latestPanels|node\.panels/.test(body), "reads latest panels after the await");
  });

  console.log(`\nplane12/b: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
};

void main();
