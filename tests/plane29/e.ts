/// <reference types="node" />
// Lane E pins, Round 29 — seq 952: drawn-text emphasis (rich text on graph
// annotations) + pie chart gaps (public-behaviour audit).
// Run: node --import tsx tests/plane29/e.ts
//
// Base origin/main 98bc6fce (2.9.0). On base this file FAILs: a Drawing has
// no bold/italic/underline fields, the drawing style bar offers no B/I/U
// toggles, and `<u>` is escaped to literal text by the label formatter (so
// even Selected-Text underline on titles never renders). On head every
// check passes. Pie pins pass on both: they pin that pie slice data is
// complete in the built figure — draw-on-pie itself (drawing bar and
// addDrawings are axis-gated) is the documented remainder, not pinned
// here as present.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";

import { drawingParts } from "../../src/views/graphs/drawings/drawings";
import { formatFigureLabels, formatLabelForPlotly } from "../../src/lib/label-format";
import { styledPlotlyText } from "../../src/views/graphs/selected-text";
import { parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import { readTable } from "../../src/lib/dataset";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs/index";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import type { Drawing } from "../../src/store/types";

let pass = 0;
let fail = 0;
const check = (label: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`ok - ${label}`);
  } catch (e) {
    fail++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const eq = (label: string, got: unknown, want: unknown) =>
  check(label, () => deepStrictEqual(got, want));

// ── drawingParts: structured emphasis renders as Plotly markup ─────────────

const textAnn = (d: Drawing) => {
  const parts = drawingParts([d], { x: false, y: false }, 13);
  return (parts.annotations as { text?: string }[])[0]?.text;
};
const shapeLabel = (d: Drawing) => {
  const parts = drawingParts([d], { x: false, y: false }, 13);
  return (parts.shapes as { label?: { text?: string } }[])[0]?.label?.text;
};

eq(
  "bold drawn text wraps its annotation in <b>",
  textAnn({ kind: "text", x0: 1, y0: 2, width: 1.5, dash: "solid", text: "Peak", bold: true }),
  "<b>Peak</b>",
);
eq(
  "italic+underline rect label nests <i><u> (styledPlotlyText order)",
  shapeLabel({ kind: "rect", x0: 0, y0: 0, x1: 3, y1: 3, width: 1.5, dash: "solid", text: "Drug", italic: true, underline: true }),
  "<i><u>Drug</u></i>",
);
eq(
  "bold+italic+underline line label nests <b><i><u>",
  shapeLabel({ kind: "line", x0: 0, y0: 0, x1: 3, y1: 3, width: 1.5, dash: "solid", text: "Along", bold: true, italic: true, underline: true }),
  "<b><i><u>Along</u></i></b>",
);
eq(
  "emphasis wraps after the newline break (seq 727 preserved)",
  textAnn({ kind: "text", x0: 1, y0: 2, width: 1.5, dash: "solid", text: "first\nsecond", bold: true }),
  "<b>first<br>second</b>",
);
eq(
  "no emphasis fields: annotation and label byte-identical to seq 727",
  [
    textAnn({ kind: "text", x0: 1, y0: 2, width: 1.5, dash: "solid", text: "first\nsecond" }),
    shapeLabel({ kind: "rect", x0: 0, y0: 0, x1: 3, y1: 3, width: 1.5, dash: "solid", text: "in\r\nside" }),
  ],
  ["first<br>second", "in<br>side"],
);
eq(
  "explicit false emphasis is no emphasis (byte-identical)",
  textAnn({ kind: "text", x0: 1, y0: 2, width: 1.5, dash: "solid", text: "Peak", bold: false, italic: false }),
  "Peak",
);

// ── Label formatter: <u> is allowlisted; everything else still escaped ─────

eq("typed <u> passes the label formatter verbatim", formatLabelForPlotly("a <u>under</u> word"), "a <u>under</u> word");
eq("typed <b>/<i> still pass verbatim", [formatLabelForPlotly("a <b>b</b>"), formatLabelForPlotly("a <i>i</i>")], ["a <b>b</b>", "a <i>i</i>"]);
eq(
  "Selected-Text underline survives whole-figure formatting (was escaped)",
  (
    formatFigureLabels({
      data: [],
      layout: { title: { text: styledPlotlyText("Growth", { underline: true }) } },
    }) as { layout: { title: { text: string } } }
  ).layout.title.text,
  "<u>Growth</u>",
);
eq("literal comparison text still escapes (p < 0.05)", formatLabelForPlotly("p < 0.05"), "p &lt; 0.05");
check("crafted tag beside a <sup> still escapes (seq 555 non-regression)", () => {
  const out = formatLabelForPlotly("x <a href='javascript:alert(1)'>y</a><sup>1</sup>");
  ok(!out.includes("<a "), `raw <a> leaked: ${out}`);
  ok(out.includes("&lt;a"), `tag not visibly escaped: ${out}`);
});
check("<u> with attributes still escapes (allowlist takes no attributes)", () => {
  const out = formatLabelForPlotly("a <u class=\"x\">bad</u> word");
  ok(out.includes("&lt;u"), `attribute-carrying <u> leaked: ${out}`);
});
check("structured emphasis composes with typed ** markers without escaping damage", () => {
  const parts = drawingParts(
    [{ kind: "text", x0: 1, y0: 2, width: 1.5, dash: "solid", text: "Peak **area**", bold: true }],
    { x: false, y: false },
    13,
  );
  const formatted = formatFigureLabels({ data: [], layout: { annotations: parts.annotations } }) as {
    layout: { annotations: { text?: string }[] };
  };
  const text = formatted.layout.annotations[0]?.text ?? "";
  ok(text.startsWith("<b>") && text.includes("area") && text.includes("</b>"), `unexpected formatted text: ${text}`);
  ok(!text.includes("&lt;"), `markup visibly escaped: ${text}`);
});

// ── Pie: slice data complete in the built figure (both commits) ─────────────

check("pie figure carries every slice label, value and percent textinfo", () => {
  const data = readTable({
    columns: ["Title", "A", "B"],
    rows: [
      ["r1", "10", "5"],
      ["r2", "20", "15"],
    ],
  });
  const options = { ...newGraphOptions("pie"), pieShowPercent: true };
  const fig = GRAPHS.pie.build(data.numeric, options, paintOf(options, 2)) as {
    data: { type?: string; labels?: string[]; values?: number[]; textinfo?: string; sort?: boolean }[];
  };
  const trace = fig.data[0]!;
  strictEqual(trace.type, "pie");
  deepStrictEqual(trace.labels, ["A", "B"]);
  deepStrictEqual(trace.values, [30, 20]);
  strictEqual(trace.textinfo, "label+percent");
  strictEqual(trace.sort, false);
});

// ── Project file: emphasis round-trips; malformed fields fail loud ──────────

const fileWithDrawings = (drawings: unknown[]) =>
  JSON.stringify({
    app: "titer",
    project: {
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "T",
          parentId: null,
          tableType: "column",
          data: { columns: ["Title", "A"], rows: [["r1", "1"]] },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Plot",
          parentId: "t1",
          graphType: "individual",
          graphOptions: { drawings },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"] },
      activeNodeId: "g1",
    },
  });

const readDrawingsOf = (drawings: unknown[]) => {
  const parsed = parseProjectText(fileWithDrawings(drawings));
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed;
};

const readDrawingsOfFromParsed = (project: Parameters<typeof serializeProjectFile>[0]) => {
  const parsed = parseProjectText(serializeProjectFile(project));
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed;
};

check("emphasis fields round-trip save → reopen exactly", () => {
  const drawings = [
    { kind: "text", x0: 1, y0: 2, text: "Peak", width: 1.5, dash: "solid", bold: true, underline: true },
    { kind: "rect", x0: 0, y0: 0, x1: 3, y1: 3, width: 1.5, dash: "solid", text: "Drug", italic: true },
  ];
  const first = readDrawingsOf(drawings);
  const got = first.project.nodes.g1!.graphOptions!.drawings!;
  strictEqual(got[0]!.bold, true);
  strictEqual(got[0]!.underline, true);
  strictEqual(got[1]!.italic, true);
  const again = readDrawingsOfFromParsed(first.project);
  deepStrictEqual(again.project.nodes.g1!.graphOptions!.drawings, got);
});

check("malformed emphasis fails loud: drawing kept, field off, warning issued", () => {
  const parsed = readDrawingsOf([
    { kind: "text", x0: 1, y0: 2, text: "Peak", width: 1.5, dash: "solid", bold: "yes" },
    { kind: "rect", x0: 0, y0: 0, x1: 3, y1: 3, width: 1.5, dash: "solid", text: "Drug", italic: 1 },
    { kind: "text", x0: 4, y0: 5, text: "Off", width: 1.5, dash: "solid", underline: false },
  ]);
  const got = parsed.project.nodes.g1!.graphOptions!.drawings!;
  strictEqual(got.length, 3, "every drawing survives");
  strictEqual(got[0]!.text, "Peak");
  strictEqual(got[0]!.bold, undefined, "string bold reads as off, not coerced");
  strictEqual(got[1]!.italic, undefined, "numeric italic reads as off, not coerced");
  strictEqual(got[2]!.underline, undefined, "false reads as off");
  const warnings = parsed.issues.filter((i) => i.severity === "warning" && /bold|italic|underline/.test(i.message));
  strictEqual(warnings.length, 1, `one loud warning expected, got: ${JSON.stringify(parsed.issues)}`);
  ok(warnings[0]!.message.includes("Plot") && warnings[0]!.message.includes("2 drawings"), `warning names graph and count: ${warnings[0]?.message}`);
});

// ── Style bar source pin (seq 727 style): toggles exist ─────────────────────

check("drawing style bar offers Bold/Italic/Underline toggles", () => {
  const bar = readFileSync("src/views/graphs/drawings/drawing-bar.tsx", "utf8");
  for (const label of ["Bold", "Italic", "Underline"]) ok(bar.includes(`"${label}"`) || bar.includes(`>${label}<`), `no ${label} toggle in drawing-bar.tsx`);
});

console.log(`\nplane29/e: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
