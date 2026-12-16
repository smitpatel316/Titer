// Lane D (seq 398/399/422/423) pins. Standalone:
//   node --import tsx tests/plane3/survival-small-format.ts
// FIX cases fail on the base commit and pass here; ORACLE cases pin
// already-correct behaviour (defaults bit-identical) so the new options
// cannot silently change an ordinary graph. At-risk oracles are hand
// counts: at risk at tick t = subjects with time >= t (an event exactly
// at t is still at risk); the cumulative-censored row counts subjects
// censored strictly before t (a censoring exactly at t joins at the
// next tick) — the semantics the existing checks.ts pins already state.
import { deepStrictEqual, ok, strictEqual } from "node:assert";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readTable } from "../../src/lib/dataset";
import { pairKey } from "../../src/lib/columns";
import type { GraphOptions } from "../../src/store/types";
import { GRAPHS, newGraphOptions, type GraphFigure } from "../../src/views/graphs";
import { INK, paintOf } from "../../src/views/graphs/plot-helpers";
import { addSignificance } from "../../src/views/graphs/significance-overlay";
import { addRegression } from "../../src/views/graphs/regression-overlay";
import { addDeming } from "../../src/views/graphs/deming-overlay";
import { addSmoothCurve } from "../../src/views/graphs/smooth-curve";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { captureLayoutStyle, readLayoutStyle, applyLayoutStyle } from "../../src/lib/saved-layouts";
import type { AnalysisResult } from "../../src/stats/types";

const failures: string[] = [];
let n = 0;
function check(name: string, fn: () => void) {
  n++;
  try {
    fn();
    console.log(`ok ${n} - ${name}`);
  } catch (e) {
    failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    console.log(`FAIL ${n} - ${name}\n  ${e instanceof Error ? e.message : String(e)}`);
  }
}

const treatments = (names: string[]) => ({
  columns: ["Title", ...names],
  rows: [
    [null, "1", "2", "3"],
    [null, "2", "3", "4"],
    [null, "3", "4", "5"],
  ].map((r) => r.slice(0, names.length + 1)),
});

type Shape = { name?: string; x0?: number; x1?: number; y0?: number; y1?: number };
type Ann = { name?: string; y?: number; yanchor?: string; yshift?: number; font?: { color?: string; size?: number } };

function sigFig(options: GraphOptions, p = 0.01): { shapes: Shape[]; annotations: Ann[] } {
  const fig: GraphFigure = { data: [], layout: {} };
  addSignificance(fig, readTable(treatments(["A", "B"])).columns, "individual", options, [
    { key: pairKey("A", "B"), group1: "A", group2: "B", p },
  ]);
  return {
    shapes: (fig.layout.shapes as Shape[] | undefined) ?? [],
    annotations: (fig.layout.annotations as Ann[] | undefined) ?? [],
  };
}
const sigOptions = (more: Partial<GraphOptions> = {}): GraphOptions => ({
  ...newGraphOptions("individual"),
  sigPairs: [pairKey("A", "B")],
  error: "none" as const,
  ...more,
});

// ── 422: pairwise bracket formatting ────────────────────────────────────

check("422 FIX: sigEndLength sets the bracket ends' drop (0 = bar alone)", () => {
  const ends = (o: GraphOptions) => sigFig(o).shapes.filter((s) => s.x0 === s.x1);
  const dflt = ends(sigOptions());
  strictEqual(dflt.length, 2, "two ends by default");
  const unit = Math.abs(dflt[0].y0! - dflt[0].y1!) / 0.35;
  const none = ends(sigOptions({ sigEndLength: 0 }));
  ok(none.every((s) => s.y0 === s.y1), "sigEndLength 0 collapses the ends onto the bar");
  const long = ends(sigOptions({ sigEndLength: 1 }));
  ok(Math.abs(Math.abs(long[0].y0! - long[0].y1!) - unit) < 1e-9, "sigEndLength 1 drops a full unit");
});

check("422 FIX: sigLabelPosition below puts the label under the bar; sigGap moves it further", () => {
  const above = sigFig(sigOptions());
  strictEqual(above.annotations[0].yanchor, "bottom", "default label anchors above");
  const below = sigFig(sigOptions({ sigLabelPosition: "below" }));
  strictEqual(below.annotations[0].yanchor, "top", "below label anchors under the bar");
  ok(below.annotations[0].y! < below.shapes[0].y0!, "below label sits under its bracket line");
  const gapped = sigFig(sigOptions({ sigLabelPosition: "below", sigGap: 6 }));
  strictEqual(gapped.annotations[0].yshift, -6, "a positive gap moves a below label away from the bar");
  strictEqual(below.annotations[0].yshift, 0, "no gap, no shift");
});

check("422 FIX: sigLabelColor colors the bracket label only (letters keep lettersColor)", () => {
  const colored = sigFig(sigOptions({ sigLabelColor: "#123456" }));
  strictEqual(colored.annotations[0].font?.color, "#123456");
  const plain = sigFig(sigOptions());
  strictEqual(plain.annotations[0].font?.color, INK, "default label color is the ink");
});

check("422 FIX: an out-of-range sigEndLength clamps at draw, never inverted", () => {
  const dflt = sigFig(sigOptions()).shapes.filter((s) => s.x0 === s.x1);
  const unit = Math.abs(dflt[0].y0! - dflt[0].y1!) / 0.35;
  const huge = sigFig(sigOptions({ sigEndLength: 99 })).shapes.filter((s) => s.x0 === s.x1);
  ok(Math.abs(Math.abs(huge[0].y0! - huge[0].y1!) - 2 * unit) < 1e-9, "sigEndLength clamps to its 2 limit");
  const negative = sigFig(sigOptions({ sigEndLength: -1 })).shapes.filter((s) => s.x0 === s.x1);
  ok(negative.every((s) => s.y0 === s.y1), "a negative sigEndLength draws the bar alone, never inverted ends");
});

check("422 ORACLE: default brackets are unchanged (ends drop 0.35 unit, label above in ink)", () => {
  const { shapes, annotations } = sigFig(sigOptions());
  strictEqual(shapes.length, 3, "bar + two ends");
  strictEqual(annotations[0].yanchor, "bottom");
  ok(annotations[0].y! > shapes[0].y0!, "label above the bar");
});

// ── 398/423: survival formatting + at-risk table ────────────────────────

const survivalData = {
  columns: ["Title", "Time", "A"],
  rows: [
    [null, "1", "1"],
    [null, "2", "0"],
    [null, "5", "1"],
    [null, "10", "1"],
    [null, "50", "0"],
  ],
};

function survivalFig(options: GraphOptions) {
  return GRAPHS.survival.build(readTable(survivalData).columns, options, paintOf(options, 1));
}

function atRiskRows(fig: GraphFigure): { label: string; values: string[] }[] {
  const annotations = (fig.layout.annotations as { xref?: string; text?: string; font?: { size?: number } }[] | undefined) ?? [];
  const rows: { label: string; values: string[] }[] = [];
  for (const a of annotations) {
    if (a.xref === "paper") {
      if (a.text === "<b>Number at risk</b>") continue;
      rows.push({ label: a.text ?? "", values: [] });
    } else if (a.xref === "x") rows.at(-1)?.values.push(a.text ?? "");
  }
  return rows;
}

check("423 FIX: the at-risk table draws on a log time axis at 1/2/5 ticks, hand counts", () => {
  const options: GraphOptions = { ...newGraphOptions("survival"), xScale: "log10" as const };
  const fig = survivalFig(options);
  deepStrictEqual((fig.layout.xaxis as { tickvals?: number[] }).tickvals, [1, 2, 5, 10, 20, 50]);
  // Hand counts — at risk: time >= tick. Censored strictly before tick
  // (censors at 2 and 50): at tick 2 the censoring at 2 is not yet counted.
  deepStrictEqual(atRiskRows(fig), [
    { label: "A", values: ["5", "4", "3", "2", "1", "1"] },
    { label: "A censored", values: ["0", "0", "1", "1", "1", "1"] },
  ]);
});

check("423 ORACLE: tick-edge semantics — event at the tick still at risk, censor joins next tick", () => {
  const data = {
    columns: ["Title", "Time", "A"],
    rows: [
      [null, "10", "1"],
      [null, "20", "0"],
      [null, "20", "1"],
    ],
  };
  const options: GraphOptions = { ...newGraphOptions("survival"), xStep: 10 };
  const fig = GRAPHS.survival.build(readTable(data).columns, options, paintOf(options, 1));
  deepStrictEqual((fig.layout.xaxis as { tickvals?: number[] }).tickvals, [0, 10, 20]);
  deepStrictEqual(atRiskRows(fig), [
    { label: "A", values: ["3", "3", "2"] },
    { label: "A censored", values: ["0", "0", "0"] },
  ]);
});

check("398 FIX: censorSymbol chooses the censor mark (tick default, plus, x)", () => {
  const symbol = (more: Partial<GraphOptions> = {}) => {
    const options: GraphOptions = { ...newGraphOptions("survival"), survivalShowAtRisk: false, ...more };
    const traces = survivalFig(options).data as { marker?: { symbol?: string } }[];
    return traces.find((t) => t.marker)?.marker?.symbol;
  };
  strictEqual(symbol(), "line-ns-open", "default tick");
  strictEqual(symbol({ censorSymbol: "plus" }), "cross", "plus mark");
  strictEqual(symbol({ censorSymbol: "x" }), "x", "x mark");
});

check("398/423 FIX: survivalAtRiskSize sizes the table text, axis text untouched", () => {
  const options: GraphOptions = { ...newGraphOptions("survival"), survivalAtRiskSize: 20 };
  const fig = survivalFig(options);
  const annotations = (fig.layout.annotations as Ann[] | undefined) ?? [];
  ok(annotations.length > 1 && annotations.every((a) => a.font?.size === 20), "every table text at 20px");
  const dflt = survivalFig(newGraphOptions("survival"));
  const dAnns = (dflt.layout.annotations as Ann[] | undefined) ?? [];
  ok(dAnns.length > 1 && dAnns.every((a) => a.font?.size === 13), "absent size keeps the graph text size (13)");
  const huge: GraphOptions = { ...newGraphOptions("survival"), survivalAtRiskSize: 99 };
  const hAnns = (survivalFig(huge).layout.annotations as Ann[] | undefined) ?? [];
  ok(hAnns.length > 1 && hAnns.every((a) => a.font?.size === 28), "an out-of-range size clamps to its 28 limit");
});

// ── 399: Fit line style wired into the overlays + panel ─────────────────

const xyData = {
  columns: ["Title", "X", "A"],
  rows: [
    [null, "1", "2"],
    [null, "2", "4"],
    [null, "3", "5"],
    [null, "4", "7"],
  ],
};

check("399 FIX: regression line and band take fitWidth/fitDash/fitColor/bandFill/bandColor", () => {
  const base = { ...newGraphOptions("xy-scatter"), regShowLine: true, regShowBand: true };
  const figOf = (options: GraphOptions) => {
    const fig: GraphFigure = { data: [], layout: {} };
    addRegression(fig, readTable(xyData).columns, options, undefined, paintOf(options, 1));
    return fig.data as { line?: { color?: string; width?: number; dash?: string }; fillcolor?: string; fill?: string }[];
  };
  const styled = figOf({
    ...base,
    fitWidth: 4,
    fitDash: "dot" as const,
    fitColor: "#ff0000",
    bandFill: 0.1,
    bandColor: "#00ff00",
  });
  const line = styled.find((t) => t.line?.width === 4);
  ok(line, `styled fit line drawn: ${JSON.stringify(styled.map((t) => t.line))}`);
  strictEqual(line!.line!.color, "#ff0000");
  strictEqual(line!.line!.dash, "dot");
  const band = styled.find((t) => t.fill === "toself" || t.fillcolor);
  ok(band?.fillcolor?.startsWith("rgba(0,255,0,") && band.fillcolor.endsWith(",0.1)"), `band styled: ${band?.fillcolor}`);
  const plain = figOf(base);
  const pLine = plain.find((t) => t.line && t.line.width === 1.5);
  ok(pLine, "default fit line keeps width 1.5");
  strictEqual(pLine!.line!.dash, "dash", "default regression line stays dashed");
  const pBand = plain.find((t) => t.fillcolor);
  ok(pBand?.fillcolor?.endsWith(",0.5)"), `default band opacity 0.5: ${pBand?.fillcolor}`);
});

check("399 FIX: Deming and smooth fit lines take the fit style; defaults unchanged", () => {
  const styled: GraphOptions = {
    ...newGraphOptions("xy-scatter"),
    fitWidth: 3,
    fitColor: "#0000ff",
    demingShowLine: true,
    demingShowOls: true,
  };
  const dFig: GraphFigure = { data: [], layout: {} };
  addDeming(dFig, readTable(xyData).columns, styled, undefined, paintOf(styled, 1));
  const dLines = (dFig.data as { line?: { color?: string; width?: number; dash?: string } }[]).map((t) => t.line);
  ok(dLines.length === 2 && dLines.every((l) => l?.width === 3 && l?.color === "#0000ff"), `Deming lines styled: ${JSON.stringify(dLines)}`);
  strictEqual(dLines.find((l) => l?.dash)?.dash, "dash", "OLS comparison line keeps its dash when no fitDash chosen");
  const fit = {
    curve: [
      { x: 1, y: 2 },
      { x: 2, y: 4 },
      { x: 3, y: 6 },
    ],
    groups: [{ name: "X" }, { name: "A" }],
  } as unknown as AnalysisResult;
  const sFig: GraphFigure = { data: [], layout: {} };
  addSmoothCurve(sFig, readTable(xyData).columns, styled, fit, paintOf(styled, 1));
  const sLine = (sFig.data as { line?: { color?: string; width?: number } }[])[0]?.line;
  deepStrictEqual([sLine?.width, sLine?.color], [3, "#0000ff"], "smooth curve styled");
});

check("399 FIX: the Format panel carries the new controls (source pin)", () => {
  const root = resolve(import.meta.dirname, "..", "..");
  const style = readFileSync(resolve(root, "src/views/graphs/format-sections-style.tsx"), "utf8");
  const stats = readFileSync(resolve(root, "src/views/graphs/format-sections-stats.tsx"), "utf8");
  for (const s of ['title="Fit line"', 'label="Censor mark"', "survivalAtRiskSize", "censorSymbol"])
    ok(style.includes(s), `style panel has ${s}`);
  for (const s of ['label="Bracket end length"', 'label="Label position"', 'label="Label color"', "sigEndLength", "sigLabelPosition", "sigLabelColor"])
    ok(stats.includes(s), `stats panel has ${s}`);
});

// ── Persistence: file round-trip + saved layouts ────────────────────────

check("persistence FIX: new options survive a file round-trip unedited and unwarned", () => {
  const fixture = {
    app: "titer",
    project: {
      nodes: {
        t1: {
          id: "t1", type: "table", name: "Data", parentId: null, tableType: "column",
          data: { columns: ["Title", "A"], rows: [[null, "1"]] },
        },
        g1: {
          id: "g1", type: "graph", name: "Plot", parentId: "t1", graphType: "individual",
          graphOptions: {
            ...newGraphOptions("individual"),
            sigEndLength: 0.8, sigLabelPosition: "below", sigLabelColor: "#123456",
          },
        },
        g2: {
          id: "g2", type: "graph", name: "Surv", parentId: "t1", graphType: "survival",
          graphOptions: {
            ...newGraphOptions("survival"),
            censorSymbol: "x", survivalAtRiskSize: 18,
          },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1", "g2"] },
      activeNodeId: "g1",
    },
  };
  const opened = parseProjectFile(JSON.parse(JSON.stringify(fixture)));
  if ("error" in opened) throw new Error(opened.error);
  const g1 = opened.project.nodes.g1.graphOptions as unknown as Record<string, unknown>;
  strictEqual(g1.sigEndLength, 0.8);
  strictEqual(g1.sigLabelPosition, "below");
  strictEqual(g1.sigLabelColor, "#123456");
  const g2 = opened.project.nodes.g2.graphOptions as unknown as Record<string, unknown>;
  strictEqual(g2.censorSymbol, "x");
  strictEqual(g2.survivalAtRiskSize, 18);
  const messages = opened.issues.map((i) => i.message).join("\n");
  for (const key of ["sigEndLength", "sigLabelPosition", "sigLabelColor", "censorSymbol", "survivalAtRiskSize"])
    ok(!messages.includes(key), `no warning names ${key}: ${messages}`);
  const reopened = parseProjectFile(JSON.parse(serializeProjectFile(opened.project)));
  if ("error" in reopened) throw new Error(reopened.error);
  strictEqual(reopened.updated, false, "round-trips unedited");
  strictEqual((reopened.project.nodes.g1.graphOptions as unknown as Record<string, unknown>).sigLabelPosition, "below");
  // A bogus choice value is dropped, never kept as a broken option.
  const bogus = JSON.parse(JSON.stringify(fixture));
  bogus.project.nodes.g1.graphOptions.sigLabelPosition = "sideways";
  bogus.project.nodes.g2.graphOptions.censorSymbol = "star";
  const dropped = parseProjectFile(bogus);
  if ("error" in dropped) throw new Error(dropped.error);
  strictEqual((dropped.project.nodes.g1.graphOptions as unknown as Record<string, unknown>).sigLabelPosition, undefined);
  strictEqual((dropped.project.nodes.g2.graphOptions as unknown as Record<string, unknown>).censorSymbol, undefined);
});

check("persistence FIX: saved layouts capture and re-read the new look fields", () => {
  const options: GraphOptions = {
    ...newGraphOptions("individual"),
    sigEndLength: 0.9, sigLabelPosition: "below", sigLabelColor: "#abcdef",
    censorSymbol: "plus", survivalAtRiskSize: 17,
  };
  const style = captureLayoutStyle(options);
  const reread = readLayoutStyle(JSON.parse(JSON.stringify(style)));
  ok(reread, "layout reads back");
  const applied = applyLayoutStyle(newGraphOptions("individual"), reread!);
  strictEqual(applied.sigEndLength, 0.9);
  strictEqual(applied.sigLabelPosition, "below");
  strictEqual(applied.sigLabelColor, "#abcdef");
  strictEqual(applied.censorSymbol, "plus");
  strictEqual(applied.survivalAtRiskSize, 17);
});

console.log(`\n${n - failures.length}/${n} passed`);
if (failures.length) {
  console.log("FAILURES:\n" + failures.map((f) => ` - ${f}`).join("\n"));
  process.exit(1);
}
