import * as React from "react";
import { createRoot } from "react-dom/client";
import { CheckInRPanel } from "../../src/views/analyses/checkin-r-panel";
import { compareCheckInR, type CheckInRBundle } from "../../src/lib/checkin-r";
import type { AnalysisResult } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";
import "../../src/styles.css";

// Slice-2 fixture (plane28/D): a Mann–Whitney result. RECORDED_R values are
// from an actual webR run of this exact table/result (lane plane28/D:
// runAnalysis("compare-two-groups", gaussian:false) then the bundle's webR
// twin; actuals equal expecteds there). The mocked executor replays them
// through the real comparison — perturbed on demand for the FAIL leg.
const RECORDED_R: Record<string, number | null> = {
  test_statistic: 1.5,
  p_value: 0.006493506493506494,
  hodges_lehmann: -2.9499999999999997,
  median_difference: -3.0999999999999996,
};

const data = {
  columns: ["Title", "A", "B"],
  rows: [
    ["", "2.1", "5.5"],
    ["", "3.0", "6.1"],
    ["", "3.4", "4.2"],
    ["", "4.2", "7.0"],
    ["", "5.1", "8.2"],
    ["", "3.0", "6.5"],
  ],
} as unknown as TableData;

const result = {
  testType: "compare-two-groups",
  subtitle: "Mann-Whitney test",
  stats: [
    { label: "Test statistic", value: 1.5 },
    { label: "P value", value: 0.006493506493506494, p: true },
    { label: "Hodges-Lehmann difference", value: -2.9499999999999997 },
    { label: "Median difference", value: -3.0999999999999996 },
  ],
  groups: [],
  notes: "",
} as AnalysisResult;

const params = { paired: false, gaussian: false, tails: "two-sided", effectSizes: true };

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
