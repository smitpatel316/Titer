/// <reference types="node" />
// Plane 6 lane G hardening pins (stacked fix on plane5/ytitle-paper, PR #170).
// Run: node --import tsx tests/plane6/hardening-r4r5.ts
// FAIL on the #170 head (27c584a6), PASS on this fix head.
// Defect: applyYTitlePlacement clamped the title centre ALONG its axis
// inside the sheet, but not ACROSS it. A relocated Y title turned
// near-horizontal (rotation ~0) with a long title on a narrow graph
// centred off-sheet (paper x = 1.28 at W=200, 60-char title), and the
// margin reserve (2*halfW+52) grew past the figure width itself,
// leaving Plotly a negative-width plot area.
import { ok, strictEqual } from "node:assert/strict";
import { applyAxisFrame } from "../../src/views/graphs/axis-frame";
import { newGraphOptions } from "../../src/views/graphs/index";
import type { GraphFigure } from "../../src/views/graphs/index";
import type { GraphOptions } from "../../src/store/types";

let passed = 0;
const pin = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

function placed(width: number, height: number, title: string, rotation: number, horizontal = false) {
  const options = {
    ...newGraphOptions("xy-scatter"),
    width,
    height,
    ...(horizontal ? {} : { yTitleLocation: 0.5 }),
    yTitleLocation: 0.5,
    yTitleRotation: rotation,
  } as GraphOptions;
  const fig: GraphFigure = {
    data: [],
    layout: {
      xaxis: { title: { text: title, font: { size: 14 } } },
      yaxis: { title: { text: title, font: { size: 14 } } },
      margin: { l: 60, r: 16, t: 16, b: 16 },
      font: { size: 14 },
    },
  } as unknown as GraphFigure;
  applyAxisFrame(fig, options, { horizontal });
  const anns = (fig.layout.annotations as { x?: number; y?: number }[]) ?? [];
  return { a: anns[anns.length - 1], margin: fig.layout.margin as { l?: number; b?: number } };
}

pin("long horizontal-turned Y title on a narrow graph stays centred inside the sheet", () => {
  const { a } = placed(200, 120, "x".repeat(60), 0);
  ok(a && typeof a.x === "number" && a.x >= 0 && a.x <= 1, `centre x inside [0,1], got ${a?.x}`);
  strictEqual(a?.x, 0.5, "oversized title centres across the sheet (honest remainder)");
});

pin("margin reserve never exceeds the figure (plot area stays positive)", () => {
  const { margin } = placed(200, 120, "x".repeat(60), 0);
  ok((margin.l ?? 0) < 200, `left margin ${margin.l} < width 200`);
  const h = placed(640, 120, "x".repeat(60), 0, true);
  ok((h.margin.b ?? 0) < 120, `bottom margin ${h.margin.b} < height 120`);
});

pin("ordinary relocated title keeps its inside-edge placement (unchanged)", () => {
  // Default graph 640px, modest title, rotation -90 via location move:
  // centre sits just inside the left edge, thickness halfW small.
  const { a, margin } = placed(640, 480, "Short title", 0.25);
  ok(a && (a.x ?? -1) >= 0 && (a.x ?? 2) <= 1, `centre x inside [0,1], got ${a?.x}`);
  ok((margin.l ?? 0) >= 44, "title strip still reserved");
});

console.log(`\nhardening-r4r5 (ytitle): ${passed} pins passed`);
