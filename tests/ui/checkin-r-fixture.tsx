import * as React from "react";
import { createRoot } from "react-dom/client";
import { CheckInRPanel } from "../../src/views/analyses/checkin-r-panel";
import { compareCheckInR, type CheckInRBundle } from "../../src/lib/checkin-r";
import type { AnalysisResult } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";
import "../../src/styles.css";

// Recorded from an actual webR run of this exact table/result (lane
// plane27/A: runAnalysis("compare-two-groups") then the bundle's webR twin;
// actuals equal expecteds there). The mocked executor below replays those
// recorded R values through the real comparison — perturbed on demand so the
// spec can drive the FAIL verdict through the same public buttons.
const RECORDED_R: Record<string, number | null> = {
  t_statistic: -4.72614178638042,
  df: 8,
  p_value: 0.0014903171688984095,
  mean_difference: -2.7799999999999994,
};

const data = {
  columns: ["Title", "A", "B"],
  rows: [
    ["", "12.1", "14.3"],
    ["", "11.4", "15.1"],
    ["", "13.2", "13.8"],
    ["", "12.8", "16.2"],
    ["", "10.9", "14.9"],
  ],
} as unknown as TableData;

const result = {
  testType: "compare-two-groups",
  subtitle: "Unpaired t test",
  stats: [
    { label: "t", value: -4.72614178638042 },
    { label: "df", value: 8 },
    { label: "P value", value: 0.0014903171688984095, p: true },
    { label: "Mean difference", value: -2.7799999999999994 },
  ],
  groups: [],
  notes: "",
} as AnalysisResult;

const params = { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided", effectSizes: true };

function Harness() {
  const [perturbed, setPerturbed] = React.useState(false);
  const runCheck = React.useCallback(
    async (bundle: CheckInRBundle) =>
      compareCheckInR(bundle, perturbed ? { ...RECORDED_R, p_value: (RECORDED_R.p_value ?? 0) + 0.01 } : RECORDED_R),
    [perturbed],
  );
  return (
    <div className="flex flex-col gap-4 p-4">
      <button type="button" onClick={() => setPerturbed((v) => !v)}>
        {perturbed ? "Perturbed: on" : "Perturbed: off"}
      </button>
      <CheckInRPanel result={result} data={data} params={params} runCheck={runCheck} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
