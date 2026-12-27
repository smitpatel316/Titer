// Clinical Risk Model Calibration & Brier Score Panel (Roadmap S2-85).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeCalibrationBrier,
  parseCalibrationRows,
} from "../stats/column/calibration-brier-suite";

const DEFAULT_CSV = [
  "y, p",
  "0, 0.05", "0, 0.08", "0, 0.10", "0, 0.15", "0, 0.18",
  "0, 0.22", "1, 0.25", "0, 0.30", "0, 0.35", "0, 0.42",
  "1, 0.50", "1, 0.58", "1, 0.65", "0, 0.72", "1, 0.78",
  "1, 0.82", "1, 0.86", "1, 0.90", "1, 0.93", "1, 0.96",
].join("\n");

export function CalibrationBrierPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [binsText, setBinsText] = useState("5");

  const result = useMemo(() => {
    if (binsText.trim() === "") {
      return { ok: false as const, error: "Bin count is required." };
    }
    const nBins = Number(binsText);
    if (!Number.isInteger(nBins) || nBins < 3) {
      return { ok: false as const, error: "Bins must be an integer >= 3." };
    }
    const parsed = parseCalibrationRows(dataText);
    if (!parsed.ok) return parsed;
    return analyzeCalibrationBrier({ rows: parsed.rows, nBins });
  }, [dataText, binsText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Risk Model Calibration &amp; Brier Score
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Bins</span>
          <input
            data-testid="cal-bins-input"
            value={binsText}
            onChange={(e) => setBinsText(e.target.value)}
            className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Outcome y (0/1), Predicted probability p (one pair per line)</span>
        <textarea
          data-testid="cal-data-input"
          rows={6}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="cal-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Brier Score</div>
              <div data-testid="cal-brier" className="text-regular-strong text-primary">
                {result.brierScore.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Brier Skill</div>
              <div data-testid="cal-bss" className="text-regular-strong text-primary">
                {result.brierSkill.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cal. Slope</div>
              <div data-testid="cal-slope" className="text-regular-strong text-primary">
                {result.calSlope.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Status</div>
              <div data-testid="cal-status" className="text-regular-strong text-primary">
                {result.calibrated ? "Well-calibrated" : "Miscalibrated"}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="cal-insert-btn"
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
