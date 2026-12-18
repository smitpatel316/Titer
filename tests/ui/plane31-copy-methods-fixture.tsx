import * as React from "react";
import { createRoot } from "react-dom/client";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import { EXPORT_SIZE_PRESETS, exportFinalWidthIn, journalSizeOptions } from "../../src/views/graphs/graph-export";
import type { AnalysisResult } from "../../src/stats/types";
import "../../src/styles.css";

// Plane31 lane C fixture: a real-shaped repeated-measures ANOVA result
// (the same numbers tests/plane31/copy-methods.ts pins) rendered through
// the real results view, so the spec drives the actual Copy methods
// button with a mocked clipboard — a type that offered no sentence on
// base e1e0b77a. Below it, the export size picker data with a journal
// preset selected, as in the seq 942 fixture.
const group = (name: string, mean: number) => ({
  name,
  n: 10,
  mean,
  median: mean,
  sd: 1,
  sem: 0.3,
  sum: mean * 10,
  min: mean - 1,
  max: mean + 1,
  q1: mean,
  q3: mean,
  range: 2,
  skewness: 0,
  kurtosis: 0,
  cv: 10,
  geoMean: mean,
  ciLow: mean - 1,
  ciHigh: mean + 1,
});
const result = {
  testType: "rm-anova",
  subtitle: "Repeated-measures one-way ANOVA",
  analyzed: {
    sets: [
      { name: "A", n: 10 },
      { name: "B", n: 10 },
      { name: "C", n: 10 },
    ],
    how: "matched",
    left: [],
  },
  summary: "The means differ across the matched groups (F = 4.21, P = 0.0234).",
  stats: [
    { label: "F", value: 4.21 },
    { label: "DFn", value: 2 },
    { label: "DFd", value: 18 },
    { label: "P value", value: 0.0234, p: true },
    { label: "R squared (eta squared)", value: 0.2381 },
  ],
  groups: [group("A", 1), group("B", 2), group("C", 3)],
  notes: "Compares means across matched groups, blocking on subject; assumes normal distributions.",
} as unknown as AnalysisResult;

function Harness() {
  const [size, setSize] = React.useState("journal-pnas-full");
  const widthIn = exportFinalWidthIn(size, undefined, "in");
  return (
    <div className="flex flex-col gap-4 p-4">
      <AnalysisResultsView result={result} params={undefined} />
      <label>
        Size (final width)
        <select data-testid="journal-size-select" value={size} onChange={(e) => setSize(e.target.value)}>
          {[...EXPORT_SIZE_PRESETS, ...journalSizeOptions()].map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <p data-testid="journal-resolved-width">
        {widthIn === undefined ? "graph own size" : `${widthIn.toFixed(3)} in`}
      </p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
