// Round 28 lane C fallthrough headless fixture: the real
// estimation-plot graph module with its Cumming multi-group panels
// and paired-ratio bootstrap, rendered through Plotly. Buttons draw
// the three-group shared-control Cumming panel and the paired-ratio
// panel; the figure under test is exposed on `window.__cummingFig`.
import * as React from "react";
import { createRoot } from "react-dom/client";
import type { Column } from "../../src/lib/dataset";
import type { GraphFigure } from "../../src/views/graphs";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { addEstimationPlot } from "../../src/views/graphs/estimation-plot";
import { loadPlotly } from "../../src/views/graphs/plotly";
import "../../src/styles.css";

declare global {
  interface Window {
    __cummingFig?: GraphFigure;
  }
}

const col = (name: string, values: number[]): Column => ({
  name,
  cells: values.map(String),
  byRow: [...values],
  values,
  rows: values.map((_, i) => i),
});

function Harness() {
  const chartRef = React.useRef<HTMLDivElement>(null);

  const draw = React.useCallback(async (ratio: boolean) => {
    const el = chartRef.current;
    if (!el) return;
    const options = {
      ...newGraphOptions("estimation-plot"),
      estimationMethod: "bca" as const,
      estimationEffect: "mean" as const,
      estimationSeed: 940,
      estimationReps: 2000,
    };
    const columns = ratio
      ? [col("Baseline", [10, 12, 11, 14, 13]), col("Week 2", [9, 10, 12, 11, 12])]
      : [
          col("Control", [10, 11, 12, 13, 14, 15]),
          col("Drug A", [14, 15, 16, 17, 18, 19]),
          col("Drug B", [16, 17, 18, 19, 20, 21]),
        ];
    const fig = GRAPHS["estimation-plot"].build(columns, options, paintOf(options, 2));
    addEstimationPlot(
      fig,
      columns,
      {
        testType: "compare-two-groups",
        subtitle: ratio ? "Ratio paired t test" : "Unpaired t test",
        stats: [],
        groups: [],
        notes: "",
        difference: ratio
          ? { mode: "ratio", estimate: 1.11, low: 0.9, high: 1.3, label: "Geometric mean ratio" }
          : { mode: "difference", estimate: -4, low: -6.1, high: -1.9, label: "Difference between means" },
      },
      paintOf(options, 2),
      options,
    );
    window.__cummingFig = fig;
    const plotly = await loadPlotly();
    await plotly.react(el, fig.data, fig.layout, { responsive: true, displayModeBar: false });
  }, []);

  return (
    <div className="flex flex-col gap-2 p-4">
      <div className="flex gap-2">
        <button type="button" onClick={() => void draw(false)}>
          Draw Cumming panels
        </button>
        <button type="button" onClick={() => void draw(true)}>
          Draw ratio bootstrap
        </button>
      </div>
      <div ref={chartRef} data-testid="cumming-chart" style={{ width: 720, height: 480 }} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
