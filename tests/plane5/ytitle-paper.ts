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
  // halfW = textH/2 = 8.125 → x = (8.125+4)/640; halfH = textW/2 = 58.5 →
  // y clamped from 0 to (58.5+4)/460.
  ok(Math.abs((a.x as number) - 12.125 / 640) < 1e-12, `x inside left edge: ${a.x}`);
  ok(Math.abs((a.y as number) - 62.5 / 460) < 1e-12, `y shifted up by the title's half-length: ${a.y}`);
  ok((a.x as number) > 0 && (a.y as number) > 0, "centre on the sheet (base put it off-sheet)");
  strictEqual((f.layout.margin as Record<string, unknown>).l, 69, "margin reserves title strip + tick room");
});

check("location 1, rotation 0: horizontal title kept inside the left edge", () => {
  const f = fig();
  applyAxisFrame(f, opts({ yTitleLocation: 1, yTitleRotation: 0 }));
  const a = ann(f);
  // halfW = 58.5 → x = 62.5/640 (base: centred at −56/640, "My" clipped);
  // halfH = 8.125 → y clamped from 1 to (460−12.125)/460.
  ok(Math.abs((a.x as number) - 62.5 / 640) < 1e-12, `x inside: ${a.x}`);
  ok(Math.abs((a.y as number) - (460 - 12.125) / 460) < 1e-12, `y inside top: ${a.y}`);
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
  ok(Math.abs((a.x as number) - 62.5 / 640) < 1e-12, `x shifted inside: ${a.x}`);
  ok(Math.abs((a.y as number) - 12.125 / 460) < 1e-12, `y inside bottom: ${a.y}`);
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
