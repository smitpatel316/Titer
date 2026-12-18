import { createRoot } from "react-dom/client";
import { readTable } from "../../src/lib/dataset";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import { conclusionOf } from "../../src/stats/report/conclusion";
import type { AnalysisResult, GroupDescriptives } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";
import "../../src/styles.css";

// Seq 948 fixture: runner-shaped two-way and three-way results (hand-built
// stats with the labels the runners emit) rendered through the real results
// view. The plain-words summary is computed here by the real conclusionOf
// from the fixture table's own structure (simulated runner stats, real
// narration code), so the spec drives the actual summary + Copy methods
// button with a mocked clipboard.
const grp = (name: string): GroupDescriptives =>
  ({
    name,
    n: 4,
    mean: 1,
    median: 1,
    sd: 1,
    sem: 0.5,
    sum: 4,
    min: 0,
    max: 2,
    q1: 0.5,
    q3: 1.5,
    range: 2,
    skewness: 0,
    kurtosis: 0,
    cv: 100,
    geoMean: 1,
    ciLow: 0,
    ciHigh: 2,
  }) as GroupDescriptives;

const twoWayTable: TableData = {
  columns: ["Title", "Control:Y1", "Control:Y2", "Drug:Y1", "Drug:Y2"],
  rows: [
    ["Week 1", "1", "2", "5", "6"],
    ["Week 2", "3", "8", "9", "4"],
  ],
  groups: 2,
  replicates: 2,
} as TableData;

const twoWayStats = [
  { label: "Group F", value: 4.2 },
  { label: "Group DFn", value: 1 },
  { label: "Group P value", value: 0.032 },
  { label: "Row F", value: 9.1 },
  { label: "Row DFn", value: 1 },
  { label: "Row P value", value: 0.4 },
  { label: "Interaction F", value: 0.85 },
  { label: "Interaction DFn", value: 1 },
  { label: "Interaction P value", value: 0.011 },
  { label: "DFd (residual)", value: 12 },
];
const twoWayParams = { design: "ordinary", posthoc: "none", posthocTarget: "groups" } as never;
const twoWayBase = {
  testType: "two-way-anova",
  subtitle: "Ordinary two-way ANOVA",
  groups: [grp("Control"), grp("Drug")],
  stats: twoWayStats,
  comparisons: [],
} as unknown as AnalysisResult;
const twoWayResult: AnalysisResult = {
  ...twoWayBase,
  summary: conclusionOf("two-way-anova", twoWayParams, twoWayBase, undefined, readTable(twoWayTable)),
};

const BANDS = [
  { name: "In vitro", count: 2 },
  { name: "In vivo", count: 2 },
];
const threeWayTable: TableData = {
  ...twoWayTable,
  rows: [
    ["Week 1", "1", "2", "5", "6"],
    ["Week 2", "3", "8", "9", "4"],
    ["Week 1", "2", "3", "6", "7"],
    ["Week 2", "4", "9", "10", "5"],
  ],
  rowGroups: BANDS,
} as TableData;
const threeStats: { label: string; value: number }[] = [];
for (const [t, f, pv] of [
  ["A", 4.2, 0.032],
  ["B", 0.5, 0.4],
  ["C", 9.1, 0.011],
  ["A:B", 0.85, 0.9],
  ["A:C", 2.0, 0.5],
  ["B:C", 0.1, 0.9],
  ["A:B:C", 0.3, 0.9],
] as [string, number, number][]) {
  threeStats.push({ label: `${t} F`, value: f }, { label: `${t} DFn`, value: 1 }, { label: `${t} P value`, value: pv });
}
threeStats.push({ label: "DFd (residual)", value: 24 });
const threeBase = {
  testType: "three-way-anova",
  subtitle: "Ordinary three-way ANOVA",
  groups: [grp("Control"), grp("Drug")],
  stats: threeStats,
  comparisons: [],
} as unknown as AnalysisResult;
const threeWayResult: AnalysisResult = {
  ...threeBase,
  summary: conclusionOf("three-way-anova", { posthoc: "none" } as never, threeBase, undefined, readTable(threeWayTable), BANDS),
};

function Harness() {
  return (
    <div className="flex flex-col gap-4 p-4">
      <div data-testid="twoway">
        <AnalysisResultsView result={twoWayResult} params={twoWayParams} />
      </div>
      <div data-testid="threeway">
        <AnalysisResultsView result={threeWayResult} params={{ posthoc: "none" } as never} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
