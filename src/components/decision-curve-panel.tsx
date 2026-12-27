// Decision Curve Analysis (DCA) Panel (Roadmap S2-88).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeDecisionCurve,
  parseDcaRows,
  parseStrictFinite,
} from "../stats/column/decision-curve-suite";

const DEFAULT_CSV = [
  "y, p",
  "0, 0.05", "0, 0.08", "0, 0.12", "0, 0.15", "0, 0.18",
  "0, 0.22", "0, 0.28", "0, 0.35", "0, 0.45", "1, 0.40",
  "1, 0.55", "1, 0.62", "1, 0.70", "1, 0.78", "1, 0.85",
  "1, 0.90", "1, 0.94", "1, 0.96", "0, 0.10", "1, 0.80",
].join("\n");

export function DecisionCurvePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [ptText, setPtText] = useState("0.20");

  const result = useMemo(() => {
    const focusThreshold = parseStrictFinite(ptText);
    if (focusThreshold === null) {
      return { ok: false as const, error: "Focus threshold p_t is required (0.01 to 0.95)." };
    }
    const parsed = parseDcaRows(dataText);
    if (!parsed.ok) return parsed;
    return analyzeDecisionCurve({ rows: parsed.rows, focusThreshold });
  }, [dataText, ptText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Decision Curve Analysis (Net Benefit &amp; Interventions Avoided)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Threshold p_t</span>
          <input
            data-testid="dca-pt-input"
            value={ptText}
            onChange={(e) => setPtText(e.target.value)}
            className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Outcome y (0/1), Risk p (0–1)</span>
        <textarea
          data-testid="dca-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="dca-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">NB (Model)</div>
              <div data-testid="dca-nb-model" className="text-regular-strong text-primary">
                {result.focusNbModel.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">NB (Treat All)</div>
              <div data-testid="dca-nb-all" className="text-regular-strong text-primary">
                {result.focusNbAll.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">NIA / 100</div>
              <div data-testid="dca-nia" className="text-regular-strong text-primary">
                {result.focusNiaPer100.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Clinical Utility</div>
              <div data-testid="dca-status" className="text-regular-strong text-primary">
                {result.beatsBoth ? "Net Benefit" : "No Gain"}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="dca-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
