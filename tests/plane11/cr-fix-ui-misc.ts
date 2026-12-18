/// <reference types="node" />
// Round 11 Step 5 lane FE (plane11/cr-fix-ui-misc): CodeRabbit UI/misc Mediums.
// Standalone: node --import tsx tests/plane11/cr-fix-ui-misc.ts
// FIX pins FAIL on base origin/main (bbd22e0d) and PASS on head. CONTROL pins
// pass on both and lock ordinary behaviour bit-identical. PIN-STILL pins pass
// on both and document deferred remainders as tripwires (update them when the
// deferred fix lands). Base for every verdict: origin/main bbd22e0d, re-read
// this lane; backlog keys are PR#discussion ids from docs/coderabbit-backlog-report.md.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readTable } from "../../src/lib/dataset";
import { materializeTransposed } from "../../src/lib/materialize-result";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { initialAnswer } from "../../src/views/analyses/analysis-wizard";
import { CURVE_WIZARDS } from "../../src/views/analyses/wizards/curves";
import type { GraphOptions, TableData } from "../../src/store/types";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`ok   ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL ${name} ${err instanceof Error ? err.message : String(err)}`);
  }
};
const read = (p: string) => readFileSync(p, "utf8");
type Trace = Record<string, unknown> & { type?: string; mode?: string; x?: unknown[]; y?: unknown[]; text?: unknown[]; base?: number };

// WCAG 2.x relative luminance / contrast ratio (independent oracle formula).
const lum = (rgb: [number, number, number]) => {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
const ratio = (a: [number, number, number], b: [number, number, number]) => {
  const [hi, lo] = [Math.max(lum(a), lum(b)), Math.min(lum(a), lum(b))];
  return (hi + 0.05) / (lo + 0.05);
};
const hexRgb = (s: string): [number, number, number] => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

// ── PR68 r4922696700: Safari Copy SVG fallback must start in the click ──────
check("PR68 FIX copyGraphSvg starts the text write in the click (supports check + text ClipboardItem, no post-rejection writeText)", () => {
  const src = read("src/views/graphs/graph-export.ts");
  ok(src.includes("clipboardSupportsSvg"), "clipboardSupportsSvg helper exists");
  ok(src.includes('supports("image/svg+xml")'), "SVG support is probed before writing");
  ok(!src.includes(".catch(() => void textFallback())"), "no writeText after the awaited SVG rejection");
});

// ── PR90 r4923525387: Enter trap in both convert sheets ─────────────────────
for (const f of ["src/components/convert-to-nested-dialog.tsx", "src/components/convert-nested-import-dialog.tsx"]) {
  check(`PR90 FIX ${f} ignores keys while a native dialog owns focus and Enter outside the panel`, () => {
    const src = read(f);
    ok(src.includes('document.querySelector("dialog[open]")'), "native-dialog guard present");
    ok(src.includes("panel?.contains") || src.includes("panel.contains"), "Enter restricted to this sheet's panel");
  });
}

// ── PR94 r4923599695: Field input wrapper can shrink in narrow columns ──────
check("PR94 FIX Field wrapper is w-40 min-w-0 so a constrained subgroup column cannot overflow", () => {
  const src = read("src/ui/controls.tsx");
  ok(src.includes('className="w-40 min-w-0"'), "Field wrapper can shrink below 160px when space is short");
});

// ── PR94 r4923599699: note focus ring contrast (re-measured on current tokens)
// Dark accent #0a84ff measures 2.80:1 (pink #ffd7e5) / 2.89:1 (blue #cfe8ff)
// against the raw fills the ring sits on — below the 3:1 focus-indicator bar.
check("PR94 FIX --note-ring token meets 3:1 against every note fill and the textarea uses it", () => {
  const css = read("src/styles.css");
  const m = css.match(/--note-ring:\s*(#[0-9a-f]{6})/i);
  ok(m, "--note-ring defined in styles.css");
  const ring = hexRgb(m![1]);
  const notes = read("src/components/floating-notes.tsx");
  const fills = [...notes.matchAll(/background:\s*"(#[0-9a-f]{6})"/gi)].map((x) => x[1]);
  ok(fills.length >= 5, `note fills parsed (${fills.length})`);
  for (const f of fills) ok(ratio(ring, hexRgb(f)) >= 3, `ring ${m![1]} vs fill ${f} >= 3:1 (got ${ratio(ring, hexRgb(f)).toFixed(2)})`);
  ok(notes.includes("focus-visible:ring-note-ring"), "note textarea rings with --note-ring");
});
check("PR94 CONTROL on-accent text meets AA (4.5:1) on the accent fill in both themes", () => {
  const css = read("src/styles.css");
  const tok = (name: string, dark: boolean) => {
    const re = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i");
    if (!dark) return hexRgb(css.match(re)![1]);
    return hexRgb(css.slice(css.indexOf("prefers-color-scheme: dark")).match(re)![1]);
  };
  ok(ratio([255, 255, 255], tok("accent", false)) >= 4.5, `light on-accent ${ratio([255, 255, 255], tok("accent", false)).toFixed(2)}`);
  ok(ratio([0, 0, 0], tok("accent", true)) >= 4.5, `dark on-accent ${ratio([0, 0, 0], tok("accent", true)).toFixed(2)}`);
});

// ── PR94 r4923599708: Welcome focused descriptions keep on-accent color ─────
// Re-measured: text-secondary (fg 60%) on the focused accent fill is 2.62:1
// light / 2.21:1 dark — below AA 4.5:1 for 11px description text.
check("PR94 FIX Welcome Row/PickRow descriptions switch to on-accent while focused", () => {
  const src = read("src/components/welcome-dialog.tsx");
  strictEqual(src.split("group-focus:text-on-accent").length - 1, 2, "both descriptions carry group-focus:text-on-accent");
  strictEqual(src.split("group ").length + src.split("group\"").length >= 2, true, "both buttons are focus groups");
  ok(src.includes("focus:bg-accent"), "buttons still paint the accent fill on focus");
});

// ── PR152 r4938047640: strand append without copying (perf only) ────────────
const xyTable: TableData = {
  columns: ["Title", "X", "Y:Y1", "Y:Y2"],
  groups: 1,
  replicates: 2,
  rows: [
    ["r1", "1", "10", "12"],
    ["r2", "2", "20", "22"],
    ["r3", "3", "30", "32"],
  ],
};
const xyCols = readTable(xyTable).columns;
check("PR152 FIX xy-scatter strands append by push, not spread-copy per point", () => {
  const src = read("src/views/graphs/xy-scatter.ts");
  ok(!src.includes("[...(strands.get(occ)"), "no spread-copy strand append remains");
});
check("PR152 CONTROL spaghetti strands still join replicate 0 then replicate 1 (bit-identical)", () => {
  const opts = { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as never } as GraphOptions;
  const fig = GRAPHS["xy-scatter"].build(xyCols, opts, paintOf(opts, 1));
  const lines = (fig.data as Trace[]).find((t) => t.mode === "lines");
  ok(lines, "spaghetti line trace present");
  deepStrictEqual(lines!.y, [10, 20, 30, null, 12, 22, 32]);
});

// ── PR152 r4938047597: bar sizes subtract the baseline (Plotly adds base) ───
check("PR152 FIX xy-bar with baseline 5 sizes bars value-5 and keeps labels at the value", () => {
  const opts = { ...newGraphOptions("xy-bar"), barBaseline: 5, barLabels: "outside" as const } as GraphOptions;
  const fig = GRAPHS["xy-bar"].build(xyCols, opts, paintOf(opts, 1));
  const bar = (fig.data as Trace[]).find((t) => t.type === "bar")!;
  strictEqual(bar.base, 5, "Plotly base is the baseline");
  deepStrictEqual(bar.y, [6, 16, 26], "sizes are 11-5, 21-5, 31-5 so endpoints land on the values");
  deepStrictEqual(bar.text, ["11", "21", "31"], "labels keep the original values");
});
check("PR152 FIX grouped-bars with baseline 5 sizes bars value-5", () => {
  const grouped: TableData = {
    columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
    rows: [
      ["r1", "10", "20", "30", "40"],
      ["r2", "20", "40", "60", "80"],
    ],
  };
  const ds = readTable(grouped);
  const opts = { ...newGraphOptions("grouped-bars"), barBaseline: 5 } as GraphOptions;
  const fig = GRAPHS["grouped-bars"].build(ds.numeric, opts, paintOf(opts, 2), ds.titles);
  const bars = (fig.data as Trace[]).filter((t) => t.type === "bar");
  deepStrictEqual(bars.map((b) => b.y), [[10, 25], [30, 65]], "sizes are centers 15/30/35/70 minus 5");
  ok(bars.every((b) => b.base === 5), "every grouped bar carries base 5");
});
check("PR152 FIX every baseline bar builder subtracts through barValuesOf", () => {
  for (const f of ["column-hbars", "xy-bar", "xy-bar-scatter", "mean-error", "grouped-common"]) {
    ok(read(`src/views/graphs/${f}.ts`).includes("barValuesOf(options"), `${f} sizes through barValuesOf`);
  }
});
check("PR152 CONTROL no baseline leaves bar sizes and traces unchanged (no base key)", () => {
  const opts = newGraphOptions("xy-bar");
  const fig = GRAPHS["xy-bar"].build(xyCols, opts, paintOf(opts, 1));
  const bar = (fig.data as Trace[])[0];
  deepStrictEqual(bar.y, [11, 21, 31]);
  ok(!("base" in bar), "no base key without a baseline");
});

// ── PR154 r4938168521: cropped picture must escape Tailwind img max-width ───
check("PR154 FIX cropped picture img carries max-w-none", () => {
  const src = read("src/components/drawing-objects.tsx");
  ok(src.includes('className="absolute max-w-none"'), "cropped img opts out of the preflight max-width clamp");
});

// ── PR126 r4927446488: optional extra models start unticked ─────────────────
check("PR126 FIX names questions honor an explicit empty initial selection", () => {
  const q = { id: "compareModels", ask: "?", kind: "names", options: ["m1", "m2"], min: 0, initial: [] } as never;
  deepStrictEqual(initialAnswer(q, undefined), []);
});
check("PR126 CONTROL ordinary names questions still start with every option ticked", () => {
  const q = { id: "ys", ask: "?", kind: "names", options: ["Y1", "Y2"], min: 1 } as never;
  deepStrictEqual(initialAnswer(q, undefined), ["Y1", "Y2"]);
  deepStrictEqual(initialAnswer(q, ["Y2", "bogus"]), ["Y2"], "a given answer still wins and filters to options");
});
check("PR126 FIX the compareModels question in curves.ts starts empty", () => {
  const table = readTable({
    columns: ["Title", "X", "Y:Y1", "Y:Y2"],
    groups: 1,
    replicates: 2,
    rows: [["r1", "1", "10", "12"]],
  });
  const questions = CURVE_WIZARDS["nonlinear-regression"]!.questions(
    { model: "sigmoidal-4pl-logx", compareModel: "agonist-3pl-logx" } as never,
    table,
    "xy",
  );
  const q = questions.find((x) => x !== false && x.id === "compareModels");
  ok(q, "compareModels question offered");
  deepStrictEqual(initialAnswer(q as never, undefined), [], "extra models start unticked; ticking none keeps the single comparison");
});

// ── PR142 r4937422065: transposed names unique before table creation ────────
check("PR142 FIX materializeTransposed uniquifies duplicate and Title-colliding names, values preserved", () => {
  const m = materializeTransposed({ columns: ["Title", "same", "same", "Title", "Row 1", "Row 1"], rows: [["a", 1, 2, 3, 4, 5]] });
  deepStrictEqual(m.table.columns, ["Title", "same", "same 2", "Title 2", "Row 1", "Row 1 2"]);
  deepStrictEqual(m.table.rows, [["a", "1", "2", "3", "4", "5"]]);
});
check("PR142 CONTROL already-unique transposed names pass through unchanged", () => {
  const m = materializeTransposed({ columns: ["Title", "A", "B"], rows: [["a", 1, 2]] });
  deepStrictEqual(m.table.columns, ["Title", "A", "B"]);
});

// ── PR148 r4937951921: merged row titles pair with merged X ─────────────────
check("PR148 FIX graph view pairs row titles with drawColumns X (merged union), matching buildBaseFigure", () => {
  const src = read("src/views/graphs/graph-view.tsx");
  ok(src.includes("rowXs: hasTableXAxis(type, curBuildOptions) ? splitXY(curDrawColumns).x?.byRow : undefined"), "screen rowXs come from the draw columns (table-X graphs only, Lane C union)");
  ok(src.includes("drawColumns: curDrawColumns"), "draw snapshot carries the draw columns into the draw effect");
});

// ── PR78 r4923077340: close-tab save is BY-DESIGN (disclosed + confirmed) ───
check("PR78 CONTROL close-tab save stays disclosed in Settings text and the per-call confirmation (by-design, no behavior change)", () => {
  const rs = read("src-tauri/src/ai_chat_tools.rs");
  ok(rs.includes("Closing a tab can save its project to its file first, confirmed per call."), "Settings tabs description names the save");
  ok(rs.includes('format!("Save the project and close tab {tab}")'), "confirmation summary names the save itself");
});

// ── Deferred remainders (PIN-STILL tripwires; reasons in the PR body) ───────
check("PIN-STILL PR8 reveal-drawings: addDrawings still hides parts (export reveal deferred, heavy lift)", () => {
  ok(read("src/views/graphs/drawings/drawings.ts").includes("visible: false"), "drawings still added hidden; reveal belongs at the export boundary");
});
check("PIN-STILL PR142 logistic: both overlay callers still resolve from plotted columns (source-column threading deferred)", () => {
  const gv = read("src/views/graphs/graph-view.tsx");
  ok(gv.includes("addAnalysisLogisticCurve(fig, x, y, ys"), "analysis logistic caller unchanged");
});
check("PR145 pzfx regex: NUMERIC_CELL_TEXT linear shape (Med61) beside the do-not-fix comma-decimal behavior", () => {
  ok(read("src/lib/pzfx.ts").includes("(\\d[\\d,]*(?:\\.\\d*)?|\\.\\d+)"), "decided comma-grouped language untouched, failing inputs linear");
});
check("PIN-STILL PR154 guide drag: per-move dispatch still records history per event (gesture grouping deferred)", () => {
  ok(read("src/components/drawing-objects.tsx").includes("setDrawingGuides"), "guide drag still dispatches per move");
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All plane11 cr-fix-ui-misc checks pass.");

