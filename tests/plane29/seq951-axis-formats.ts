/// <reference types="node" />
// Seq 951 (plane29 lane D): axis-format remainders from the #382 audit.
//   #21 Automatic axes wrote thousands separators ("100,000") while tables
//       write plain figures ("100000"); automatic numeric axes now take the
//       separator-free "~r" tickformat in applyNumberFormats.
//   #12 Excel-thousands paste ("10,000", "1,234.5") sat as text with no
//       warning (seq 728 covers decimal commas only); detection + one-click
//       convert now mirror that banner.
// Power-of-10 / Scientific-E formats are #382's lane — not redone here.
// Standalone: `node --import tsx tests/plane29/seq951-axis-formats.ts`.
// New APIs are reached through namespaces so the base run fails per-check
// instead of at import time. Controls (already true on base) pass both ways.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions, type TableData } from "../../src/store/types";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { captureLayoutStyle, readLayoutStyle } from "../../src/lib/saved-layouts";
import { readTable } from "../../src/lib/dataset";
import { parseCell } from "../../src/lib/numeric";
import * as DF from "../../src/lib/decimal-format";
import * as TD from "../../src/views/tables/table-data";
import * as PH from "../../src/views/graphs/plot-helpers";
import { heatmapColorbar } from "../../src/views/graphs/heatmap";
import { withInset } from "../../src/views/graphs/graph-inset";
import { GRAPHS, newGraphOptions, type GraphFigure } from "../../src/views/graphs/index";

let passed = 0;
let failed = 0;
const failedNames: string[] = [];
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    failedNames.push(name);
    console.log(`FAIL - ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const fig = (layout: Record<string, unknown>, data: unknown[] = []): GraphFigure =>
  ({ data, layout }) as unknown as GraphFigure;
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...newGraphOptions("xy-scatter"), ...patch });
const axisOf = (f: GraphFigure, key: string) => f.layout[key] as Record<string, unknown>;
const AUTO = "~r";

const xyCols = readTable({
  columns: ["X", "A", "B"],
  rows: [
    ["0", "-5000", "0"],
    ["0.5", "0", "50000"],
    ["100000", "100000", "100000"],
  ],
}).numeric;
const xyFig = (patch: Partial<GraphOptions> = {}) => {
  const o = opts(patch);
  return GRAPHS["xy-scatter"].build(xyCols, o, PH.paintOf(o, 1));
};

// ── Controls already true on base: explicit formats are separator-free ─────

check("control: numberTickformat maps decimal/scientific separator-free, auto to undefined", () => {
  strictEqual(PH.numberTickformat({ format: "decimal", decimals: 0 }), ".0f");
  strictEqual(PH.numberTickformat({ format: "decimal", decimals: 2 }), ".2f");
  strictEqual(PH.numberTickformat({ format: "scientific", decimals: 3 }), ".3e");
  strictEqual(PH.numberTickformat({ format: "auto" }), undefined);
  strictEqual(PH.numberTickformat(undefined), undefined);
  ok(!PH.numberTickformat({ format: "decimal", decimals: 2 })!.includes(","), "no grouping flag");
  ok(!PH.numberTickformat({ format: "scientific", decimals: 2 })!.includes(","), "no grouping flag");
});

check("control: explicit decimal/scientific still win over the automatic default", () => {
  const f = xyFig({
    xNumberFormat: { format: "scientific", decimals: 1 },
    yNumberFormat: { format: "decimal", decimals: 0 },
  });
  PH.applyNumberFormats(
    f,
    opts({ xNumberFormat: { format: "scientific", decimals: 1 }, yNumberFormat: { format: "decimal", decimals: 0 } }),
  );
  strictEqual(axisOf(f, "xaxis").tickformat, ".1e");
  strictEqual(axisOf(f, "yaxis").tickformat, ".0f");
});

// ── #21: automatic numeric axes are separator-free ─────────────────────────

check("#21: automatic xy axes take the separator-free tickformat", () => {
  const f = xyFig();
  PH.applyNumberFormats(f, opts());
  strictEqual(axisOf(f, "xaxis").tickformat, AUTO);
  strictEqual(axisOf(f, "yaxis").tickformat, AUTO);
  strictEqual(PH.AUTO_TICKFORMAT, AUTO);
});

check("#21: explicitly stored {format:auto} also takes the separator-free tickformat", () => {
  const f = fig({ xaxis: { type: "linear" }, yaxis: { type: "linear" } });
  PH.applyNumberFormats(f, opts({ xNumberFormat: { format: "auto" }, yNumberFormat: { format: "auto", decimals: 5 } }));
  strictEqual(axisOf(f, "xaxis").tickformat, AUTO);
  strictEqual(axisOf(f, "yaxis").tickformat, AUTO);
});

check("#21: right axis (yaxis2) automatic is separator-free; absent axis is skipped", () => {
  const f = fig({ xaxis: { type: "linear" }, yaxis: { type: "linear" }, yaxis2: { type: "linear" } });
  PH.applyNumberFormats(f, opts());
  strictEqual(axisOf(f, "yaxis2").tickformat, AUTO);
  const g = fig({ xaxis: { type: "linear" }, yaxis: { type: "linear" } });
  PH.applyNumberFormats(g, opts({ y2NumberFormat: { format: "decimal", decimals: 1 } }));
  strictEqual(axisOf(g, "yaxis2"), undefined);
});

check("#21: horizontal graphs map the value-axis automatic format onto physical X", () => {
  const f = fig({ xaxis: { type: "linear" }, yaxis: { type: "category" } });
  PH.applyNumberFormats(f, opts(), true);
  strictEqual(axisOf(f, "xaxis").tickformat, AUTO);
  strictEqual(axisOf(f, "yaxis").tickformat, undefined);
});

check("#21: category, tickmode-array and date axes keep their own labels (no format stamped)", () => {
  const f = fig({
    xaxis: { type: "category" },
    yaxis: { type: "linear", tickmode: "array", tickvals: [0, 100000], ticktext: ["0", "100000"] },
  });
  PH.applyNumberFormats(f, opts());
  strictEqual(axisOf(f, "xaxis").tickformat, undefined);
  strictEqual(axisOf(f, "yaxis").tickformat, undefined);
  const d = fig({ xaxis: { type: "date" }, yaxis: { type: "linear" } });
  PH.applyNumberFormats(d, opts());
  strictEqual(axisOf(d, "xaxis").tickformat, undefined);
  strictEqual(axisOf(d, "yaxis").tickformat, AUTO);
});

check("#21: grouped bars format the value axis automatic, category X untouched", () => {
  const cols = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["r1", "1000", "2000"],
      ["r2", "3000", "4000"],
    ],
  }).numeric;
  const o = newGraphOptions("grouped-bars");
  const f = GRAPHS["grouped-bars"].build(cols, o, PH.paintOf(o, 2));
  PH.applyNumberFormats(f, o);
  strictEqual(axisOf(f, "yaxis").tickformat, AUTO);
  strictEqual(axisOf(f, "xaxis").tickformat, undefined);
});

const logCols = readTable({
  columns: ["X", "A", "B"],
  rows: [
    ["0.5", "0.01", "3"],
    ["2", "100", "30"],
    ["9", "100000", "300"],
  ],
}).numeric;
const logFig = (patch: Partial<GraphOptions> = {}) => {
  const o = opts(patch);
  return GRAPHS["xy-scatter"].build(logCols, o, PH.paintOf(o, 1));
};

check("control+#21: log automatic keeps power labels (already separator-free), byte-identical", () => {
  const f = logFig({ yScale: "log10" });
  const before = JSON.stringify(axisOf(f, "yaxis"));
  PH.applyNumberFormats(f, opts({ yScale: "log10" }));
  strictEqual(JSON.stringify(axisOf(f, "yaxis")), before);
  const texts = axisOf(f, "yaxis").ticktext as string[];
  ok(texts.includes("100000"), `log plain label present: ${texts.join(",")}`);
  ok(
    texts.every((t) => !t.includes(",")),
    "no log label carries a separator",
  );
});

check("control: log explicit formats relabel powers incl. boundaries (seq 404)", () => {
  const f = logFig({ yScale: "log10", yNumberFormat: { format: "decimal", decimals: 1 } });
  PH.applyNumberFormats(f, opts({ yScale: "log10", yNumberFormat: { format: "decimal", decimals: 1 } }));
  const y = axisOf(f, "yaxis");
  const vals = y.tickvals as number[];
  const texts = y.ticktext as string[];
  strictEqual(texts[vals.indexOf(1)], "1.0");
  strictEqual(texts[vals.indexOf(100000)], "100000.0");
  strictEqual(texts[vals.indexOf(0.01)], "0.0");
});

check("#21: user-added ticks on an automatic axis carry no separators (zero/neg/large/small)", () => {
  const f = xyFig();
  const o = opts({ yTicks: [0, -5000, 0.00001, 100000, 1234567] });
  PH.applyNumberFormats(f, o);
  PH.applyAdditionalTicks(f, o);
  const texts = axisOf(f, "yaxis").ticktext as string[];
  ok(
    texts.every((t) => !t.includes(",")),
    `labels: ${texts.join(",")}`,
  );
  ok(texts.includes("0"), "zero label");
  ok(texts.includes("-5000"), "negative label without separator");
  ok(texts.includes("100000"), "large label without separator");
});

check("#21: automatic pass touches layout labels only — traces bit-identical", () => {
  const f = xyFig();
  const dataBefore = JSON.stringify(f.data);
  PH.applyNumberFormats(f, opts());
  strictEqual(JSON.stringify(f.data), dataBefore);
});

check("#21: inset axes take the separator-free tickformat", () => {
  const f = logFig();
  const o = opts({ inset: { xMin: 1, xMax: 2, yMin: 1, yMax: 200, xDomain: [0.6, 0.95], yDomain: [0.65, 0.95] } });
  withInset(f, o);
  strictEqual(axisOf(f, "xaxis2").tickformat, AUTO);
  strictEqual(axisOf(f, "yaxis2").tickformat, AUTO);
});

check("control: heatmap colour bar format untouched by this lane", () => {
  deepStrictEqual(heatmapColorbar(opts()), { exponentformat: "none" });
});

check("round-trip: axis formats survive .hlx save/load (auto/decimal/scientific + broken)", () => {
  const nodes = {
    t1: {
      id: "t1",
      type: "table",
      name: "T",
      parentId: null,
      tableType: "xy",
      data: { columns: ["Title", "X", "Y"], rows: [] },
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "G",
      parentId: "t1",
      graphType: "xy-scatter",
      graphOptions: {
        ...DEFAULT_GRAPH_OPTIONS,
        xNumberFormat: { format: "auto", decimals: 3 },
        yNumberFormat: { format: "decimal", decimals: 1 },
        y2NumberFormat: { format: "scientific", decimals: 4 },
      },
    },
  };
  const text = serializeProjectFile({
    nodes,
    rootOrder: ["t1"],
    childOrder: { t1: ["g1"] },
    activeNodeId: "g1",
  } as never);
  const parsed = parseProjectFile(JSON.parse(text));
  if ("error" in parsed) throw new Error(parsed.error);
  const o = parsed.project.nodes.g1.graphOptions!;
  deepStrictEqual(o.xNumberFormat, { format: "auto", decimals: 3 });
  deepStrictEqual(o.yNumberFormat, { format: "decimal", decimals: 1 });
  deepStrictEqual(o.y2NumberFormat, { format: "scientific", decimals: 4 });
  const broken = JSON.parse(text) as { project: { nodes: Record<string, { graphOptions: Record<string, unknown> }> } };
  broken.project.nodes.g1.graphOptions.yNumberFormat = { format: "bogus", decimals: 2 };
  const parsed2 = parseProjectFile(broken);
  if ("error" in parsed2) throw new Error(parsed2.error);
  strictEqual(parsed2.project.nodes.g1.graphOptions!.yNumberFormat, undefined, "unknown format reads as none");
});

check("round-trip: axis formats survive saved-layout capture/read", () => {
  const style = captureLayoutStyle(
    opts({ xNumberFormat: { format: "auto" }, yNumberFormat: { format: "scientific", decimals: 3 } }),
  );
  deepStrictEqual(style.xNumberFormat, { format: "auto" });
  deepStrictEqual(style.yNumberFormat, { format: "scientific", decimals: 3 });
  const read = readLayoutStyle({
    xNumberFormat: { format: "auto" },
    yNumberFormat: { format: "decimal", decimals: 0 },
    y2NumberFormat: { format: "bogus" },
  })!;
  deepStrictEqual(read.xNumberFormat, { format: "auto" });
  deepStrictEqual(read.yNumberFormat, { format: "decimal", decimals: 0 });
  strictEqual(read.y2NumberFormat, undefined);
});

// ── #12: Excel-thousands paste detection + convert ─────────────────────────

check("#12: thousandsToPlain strips grouping (large/decimal/negative/exponent)", () => {
  const cases: [string, string][] = [
    ["10,000", "10000"],
    ["100,000", "100000"],
    ["1,000,000", "1000000"],
    ["1,234.5", "1234.5"],
    ["-1,234.5", "-1234.5"],
    ["+12,345", "+12345"],
    ["9,999,999,999", "9999999999"],
    ["1,100", "1100"],
    ["1,234.5e-2", "1234.5e-2"],
    ["1,000,000e3", "1000000e3"],
  ];
  for (const [input, expected] of cases) strictEqual(DF.thousandsToPlain(input), expected, input);
});

check("#12: converted thousands values parse to the grouped numbers (boundaries)", () => {
  const cases: [string, number][] = [
    ["0,000", NaN], // sentinel replaced below: leading-zero group is not thousands
    ["-1,234.5", -1234.5],
    ["1,234.5e-2", 12.345],
    ["9,999,999,999", 9999999999],
    ["1,000,000", 1000000],
  ];
  for (const [input, expected] of cases.slice(1)) {
    const converted = DF.thousandsToPlain(input);
    ok(converted !== null, input);
    strictEqual(parseCell(converted), expected, input);
  }
  strictEqual(DF.thousandsToPlain("0,000"), null, "zero-padded group is not Excel thousands");
  strictEqual(DF.thousandsToPlain("0,001"), null, "leading-zero group excluded (decimal-comma territory)");
});

check("#12: non-thousands strings are left alone", () => {
  const negatives = [
    "1,5",
    "1,23",
    "1,2345",
    "12,34,567",
    "1,234,56",
    "1,234.5.6",
    "hello, world",
    // "1 234" was a negative here until seq 969 made space grouping
    // a convert offer; its pins live in tests/helix118/seq968-969.ts.
    ",500",
    "1234",
    "1.5",
    "",
    "1,",
    "1,234e",
    "-0,000",
    "1,234,567.89.1",
    "2024-01,000",
    "1,234e3",
    "4,096e+007", // single group + exponent is a decimal comma (seq 728), not thousands
  ];
  for (const input of negatives) strictEqual(DF.thousandsToPlain(input), null, JSON.stringify(input));
});

check("#12: thousands and decimal-comma readings are disjoint", () => {
  const corpus = ["1,234", "1,5", "1,234.5", "1.234,5", "1,000,000", "4,096e+007", "12,345.67", "1,2345", "9,999.5e3"];
  for (const value of corpus) {
    const both = DF.thousandsToPlain(value) !== null && DF.decimalCommaToPoint(value) !== null;
    ok(!both, `${value}: both readings claimed it`);
  }
  // Controls already true on base (seq 728):
  strictEqual(DF.decimalCommaToPoint("1.234,5"), "1234.5");
  strictEqual(DF.decimalCommaToPoint("1,000,000"), null, "grouped thousands stay text for seq 728");
});

const thousandsTable: TableData = {
  columns: ["Title", "A", "B", "Calc"],
  calculated: [{ name: "Calc", formula: "A + B" }],
  rows: [
    ["10,000", "10,000", "1,234.5", "2,500"],
    ["r2", "3.5", "-200,000", null],
  ],
};

check("#12: detection finds data cells, skips row titles and calculated columns", () => {
  deepStrictEqual(DF.thousandsGroupedCells(thousandsTable), [
    { r: 0, c: 1, value: "10,000", converted: "10000" },
    { r: 0, c: 2, value: "1,234.5", converted: "1234.5" },
    { r: 1, c: 2, value: "-200,000", converted: "-200000" },
  ]);
  strictEqual(DF.hasThousandsGroupedCells(thousandsTable), true);
});

check("#12: detection skips hand-typed categorical/label columns, includes auto-detected", () => {
  const mv: TableData = {
    columns: ["Title", "Dose", "ID", "Auto", "Y"],
    variableTypes: {
      Dose: { type: "categorical", manual: true },
      ID: { type: "label", manual: true },
      Auto: { type: "categorical", manual: false },
    },
    rows: [["r1", "10,000", "20,000", "30,000", "40,000"]],
  };
  deepStrictEqual(
    DF.thousandsGroupedCells(mv).map((cell) => cell.c),
    [3, 4],
  );
});

check("#12: one-click convert rewrites exactly the detected cells, input untouched", () => {
  const converted = TD.convertThousandsGrouped(thousandsTable);
  deepStrictEqual(converted.rows, [
    ["10,000", "10000", "1234.5", "2,500"],
    ["r2", "3.5", "-200000", null],
  ]);
  strictEqual(thousandsTable.rows[0]?.[1], "10,000", "conversion doesn't mutate the original table");
  deepStrictEqual(DF.thousandsGroupedCells(converted), [], "nothing left after converting");
  strictEqual(DF.hasThousandsGroupedCells(converted), false);
  strictEqual(TD.hasThousandsGrouped(thousandsTable), true);
  strictEqual(TD.hasThousandsGrouped(converted), false);
  // Untouched rows keep identity (next dataset read diffs cheaply).
  const partial: TableData = {
    columns: ["Title", "A"],
    rows: [
      ["r1", "10,000"],
      ["r2", "42"],
    ],
  };
  const out = TD.convertThousandsGrouped(partial);
  strictEqual(out.rows[1], partial.rows[1]);
  ok(out.rows[0] !== partial.rows[0], "changed row is copied");
});

check("#12: ordinary values bit-identical after convert (stats see the same numbers)", () => {
  const converted = TD.convertThousandsGrouped(thousandsTable);
  for (const { r, c, converted: plain } of DF.thousandsGroupedCells(thousandsTable)) {
    strictEqual(converted.rows[r][c], plain);
    ok(parseCell(plain) !== null, `converted ${plain} parses`);
  }
  strictEqual(converted.rows[1][1], thousandsTable.rows[1][1]);
  strictEqual(converted.rows[0][3], thousandsTable.rows[0][3], "calculated column cell untouched");
  strictEqual(converted.rows[0][0], thousandsTable.rows[0][0], "row title untouched");
});

check("control: point-mode entry stores thousands as typed; comma-mode decimal entry unchanged", () => {
  strictEqual(DF.normalizeDecimalInput("10,000", "."), "10,000");
  strictEqual(DF.normalizeDecimalInput("1,5", ","), "1.5");
  strictEqual(DF.normalizeDecimalInput("1,5", "."), "1,5");
  const clean: TableData = {
    columns: ["Title", "A"],
    rows: [
      ["r1", "10000"],
      ["r2", "1.5"],
    ],
  };
  deepStrictEqual(DF.thousandsGroupedCells(clean), []);
  strictEqual(DF.hasThousandsGroupedCells(clean), false);
});

check("#12 wiring: grid surfaces the offer with a convert action (source pin)", () => {
  const root = new URL("../../", import.meta.url);
  const grid = readFileSync(new URL("src/views/tables/grid.tsx", root), "utf8");
  ok(grid.includes("thousandsGroupedCells"), "the grid doesn't detect thousands-grouped cells");
  ok(grid.includes("convertThousandsGrouped"), "the grid offers no thousands convert");
  ok(grid.includes("thousands-banner"), "the grid shows no thousands banner");
  const menu = readFileSync(new URL("src/views/tables/grid-menu.ts", root), "utf8");
  ok(menu.includes("hasThousandsGrouped"), "the grid menu offers no thousands convert");
});

console.log(`seq951 pins: ${passed} passed / ${failed} failed`);
if (failed) {
  console.log(`failed: ${failedNames.join(" | ")}`);
  process.exit(1);
}
