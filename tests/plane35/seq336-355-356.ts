/// <reference types="node" />
// Plane seq 336 (multi-line titles), 355 (edited legend text +
// rectangular keys), 356 (Resize Graph: frame + fonts + symbols).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatLabelForPlotly, formatLabelNodes } from "../../src/lib/label-format";
import { applyLegendLabels, legendLabelFor, withLegendLabel } from "../../src/lib/legend-labels";
import { scaledGraphOptions } from "../../src/lib/graph-resize";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok ${passed} - ${name}`); };

check("seq336 multi-line title breaks in Plotly and React, idempotent", () => {
  strictEqual(formatLabelForPlotly("Dose\n(mg/kg)"), "Dose<br>(mg/kg)");
  strictEqual(formatLabelForPlotly(formatLabelForPlotly("H_2O\nCO_2")), "H<sub>2</sub>O<br>CO<sub>2</sub>");
  const nodes = formatLabelNodes("A\nB");
  ok(nodes.some((n) => typeof n === "object" && n !== null && (n as { type?: string }).type === "br"));
  ok(read("src/views/tables/grid.tsx").includes("Shift+Enter breaks a title"));
});

check("seq355 legend label edit/revert + figure application", () => {
  const opts = { ...DEFAULT_GRAPH_OPTIONS };
  strictEqual(legendLabelFor(opts, "Control"), "Control");
  const labels = withLegendLabel(opts, "Control", "Vehicle");
  deepStrictEqual(labels, { Control: "Vehicle" });
  strictEqual(withLegendLabel({ ...opts, legendLabels: labels }, "Control", "Control"), undefined);
  const fig = {
    data: [
      { type: "bar", name: "Control" },
      { type: "bar", name: "Treated", showlegend: false },
    ],
    layout: {} as Record<string, unknown>,
  };
  applyLegendLabels(fig, { ...opts, legendLabels: { Control: "Vehicle", Treated: "Drug" }, legendKeyShape: "rectangular" });
  strictEqual((fig.data[0] as { name: string }).name, "Vehicle");
  strictEqual((fig.data[1] as { name: string }).name, "Treated");
  strictEqual((fig.data[0] as { legendwidth?: number }).legendwidth, 40);
  ok(read("src/views/graphs/format-sections-style.tsx").includes("Revert legend to column titles"));
});

check("seq356 resize scales frame, font and symbols together, clamped", () => {
  const opts = { ...DEFAULT_GRAPH_OPTIONS, width: 640, height: 460, fontSize: 13, pointSize: 7 };
  deepStrictEqual(scaledGraphOptions(opts, 1.25), { width: 800, height: 575, fontSize: 16.3, pointSize: 8.8 });
  deepStrictEqual(scaledGraphOptions(opts, 1), {});
  deepStrictEqual(scaledGraphOptions(opts, Number.NaN), {});
  const big = scaledGraphOptions({ ...opts, width: 2400, fontSize: 28 }, 2);
  strictEqual(big.width, 2400);
  strictEqual(big.fontSize, 28);
  ok(read("src/views/graphs/format-panel.tsx").includes("Resize graph + fonts"));
});
console.log(`${passed} checks passed`);
