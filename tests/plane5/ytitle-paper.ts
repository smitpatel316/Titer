/// <reference types="node" />
// Plane 5 lane B pins (stacked on plane3/axis-frame-inspector, PR #148),
// standalone: `node --import tsx tests/plane5/ytitle-paper.ts`.
// FAIL on the stacked base (258c9f7a): the relocated Y title centred 56px
// outside the sheet (clipped at location 0/1 and when turned horizontal —
// the frame visual proof's screenshots), and no panel statement of the
// paperColor-over-transparent precedence. PASS on head.
// Expected placements are computed from the documented estimate (0.6em per
// character, 1.25em line height, 4px gap) at the defaults W=640, H=460,
// title font 13 — "My Y Axis Title" is 15 chars: textW=117, textH=16.25.
// Sweep 129 M11: paper coordinates span the plot area (inside the
// margins l/r/t/b = 60/16/16/40 here), not the figure, so a centre just
// inside the figure edge is a negative paper fraction; M10: the
// option's clockwise rotation negates into Plotly's counter-clockwise
// textangle.
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GRAPH_OPTIONS, type GraphOptions } from "../../src/store/types";
import { applyAxisFrame, resolvedFrameColors } from "../../src/views/graphs/axis-frame";
import type { GraphFigure } from "../../src/views/graphs/index";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};
const opts = (patch: Partial<GraphOptions> = {}): GraphOptions => ({ ...DEFAULT_GRAPH_OPTIONS, ...patch });
function fig(title = "My Y Axis Title"): GraphFigure {
  return {
    data: [],
    layout: {
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "#ffffff",
      font: { color: "#111827", size: 13 },
      margin: { l: 60, r: 16, t: 16, b: 40 },
      xaxis: { type: "linear", title: { text: "X", standoff: 12 } },
      yaxis: { type: "linear", title: { text: title, standoff: 2, font: { size: 13 } } },
    },
  } as unknown as GraphFigure;
}
const ann = (f: GraphFigure) => (f.layout.annotations as Record<string, unknown>[])[0];

check("location 0, rotation −90: title shifted inside the sheet, never below it", () => {
  const f = fig();
  applyAxisFrame(f, opts({ yTitleLocation: 0, yTitleRotation: -90 }));
  const a = ann(f);
  // halfW = textH/2 = 8.125, margin l grows to 69, plotW = 555: the
  // centre 12.125px from the figure's left edge is paper
  // (12.125−69)/555, left of the tick labels. halfH = textW/2 = 58.5,
  // plotH = 404: y clamped from 0 to (62.5−40)/404 so the title's foot
  // stays on the sheet.
  ok(Math.abs((a.x as number) - -56.875 / 555) < 1e-12, `x in the reserved strip: ${a.x}`);
  ok(Math.abs((a.y as number) - 22.5 / 404) < 1e-12, `y shifted up by the title's half-length: ${a.y}`);
  strictEqual(a.textangle, 90, "rotation −90 (bottom-to-top) is textangle 90");
  ok((a.x as number) < 0 && (a.y as number) > 0, "centre in the margin strip, on the sheet");
  strictEqual((f.layout.margin as Record<string, unknown>).l, 69, "margin reserves title strip + tick room");
});

check("location 1, rotation 0: horizontal title kept inside the left edge", () => {
  const f = fig();
  applyAxisFrame(f, opts({ yTitleLocation: 1, yTitleRotation: 0 }));
  const a = ann(f);
  // halfW = 58.5, margin l grows to 169, plotW = 455: centre 62.5px
  // from the left edge is paper (62.5−169)/455. At location 1 the
  // short title's top (444+8.125px) is already inside the sheet, so
  // y stays at the plot top.
  ok(Math.abs((a.x as number) - -106.5 / 455) < 1e-12, `x in the reserved strip: ${a.x}`);
  strictEqual(a.y, 1, `y at the plot top, inside the sheet: ${a.y}`);
  strictEqual((f.layout.margin as Record<string, unknown>).l, 169, "margin reserves the horizontal title + ticks");
});

check("mid-axis placement is unshifted; the default placement is untouched", () => {
  const f = fig("Y units");
  applyAxisFrame(f, opts({ yTitleLocation: 0.9, yTitleRotation: 0 }));
  strictEqual(ann(f).y, 0.9, "0.9 needs no shift for a short title (the inherited pin's case)");
  const d = fig();
  applyAxisFrame(d, opts({}));
  strictEqual(d.layout.annotations, undefined, "defaults: no annotation, axis title kept");
  strictEqual(((d.layout.yaxis as Record<string, unknown>).title as Record<string, unknown>).text, "My Y Axis Title");
});

check("horizontal graphs: the title sits inside the bottom edge, shifted along X", () => {
  const f = fig();
  // A horizontal graph's logical Y title is the physical X axis's title.
  ((f.layout.xaxis as Record<string, unknown>).title as Record<string, unknown>).text = "My Y Axis Title";
  applyAxisFrame(f, opts({ yTitleLocation: 0, yTitleRotation: 0 }), { horizontal: true });
  const a = ann(f);
  // plotW = 564 (l=60, r=16): x clamped from 0 to (62.5−60)/564 so the
  // title's left end stays on the sheet. Margin b grows to 69,
  // plotH = 375: centre 12.125px from the bottom edge is paper
  // (12.125−69)/375, below the tick labels.
  ok(Math.abs((a.x as number) - 2.5 / 564) < 1e-12, `x shifted inside: ${a.x}`);
  ok(Math.abs((a.y as number) - -56.875 / 375) < 1e-12, `y in the reserved strip: ${a.y}`);
  ok((f.layout.margin as Record<string, unknown>).b as number >= 68, "bottom margin reserved");
});

check("paper colour precedence: an explicit paper colour wins over Transparent, and the panel says so", () => {
  // Decision (stated in the panel): the specific page colour replaces the
  // generic background choice — seq 409's own wording. Transparent only
  // draws when no paper colour is set.
  strictEqual(resolvedFrameColors(opts({ background: "transparent", paperColor: "#123456" })).paper, "#123456");
  strictEqual(resolvedFrameColors(opts({ background: "transparent" })).paper, "rgba(0,0,0,0)");
  const f = fig();
  applyAxisFrame(f, opts({ background: "transparent", paperColor: "#123456" }));
  strictEqual(f.layout.paper_bgcolor, "#123456", "figure-level: the colour wins over the transparent choice");
  const panel = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "../../src/views/graphs/format-panel.tsx"), "utf8");
  ok(panel.includes("the paper colour above wins"), "panel states the precedence where both choices live");
  ok(panel.includes("kept inside the sheet"), "panel states the Y-title kept-inside behaviour");
});

console.log(`\n${n} plane5 ytitle-paper pins passed`);
