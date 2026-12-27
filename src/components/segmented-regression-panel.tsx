// Segmented (Piecewise / Broken-Stick) Linear Regression Panel (Roadmap S2-81).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitSegmentedRegression,
  parseSegmentedPoints,
} from "../stats/xy/segmented-regression";

const NOISE = [0.15, -0.15, 0.1, -0.1, 0.12, -0.12, 0.14, -0.14, 0.1, -0.1, 0.12, -0.12];
const DEFAULT_POINTS = Array.from({ length: 12 }, (_, i) => {
  const x = i + 1;
  const y = 10 + 0.5 * x + 3.0 * Math.max(0, x - 6.0) + NOISE[i];
  return `${x}, ${y.toFixed(2)}`;
}).join("\n");
const DEFAULT_CSV = `X, Y\n${DEFAULT_POINTS}`;

export function SegmentedRegressionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    const parsed = parseSegmentedPoints(dataText);
    if (!parsed.ok) return parsed;
    return fitSegmentedRegression({
      points: parsed.points,
      alpha: Number(alphaText),
    });
  }, [dataText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Segmented (Broken-Stick) Linear Regression
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>α</span>
          <select
            data-testid="seg-alpha-select"
            value={alphaText}
            onChange={(e) => setAlphaText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="0.05">0.05</option>
            <option value="0.01">0.01</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>X, Y pairs (one per line; optional header)</span>
        <textarea
          data-testid="seg-data-input"
          rows={6}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="seg-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Breakpoint (ψ)</div>
              <div data-testid="seg-breakpoint" className="text-regular-strong text-primary">
                {result.breakpoint.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope 1</div>
              <div data-testid="seg-slope1" className="text-regular-strong text-primary">
                {result.slope1.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope 2</div>
              <div data-testid="seg-slope2" className="text-regular-strong text-primary">
                {result.slope2.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Preferred</div>
              <div data-testid="seg-model" className="text-regular-strong text-primary">
                {result.preferredModel === "segmented" ? "Segmented" : "Linear"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">F-test p</div>
              <div data-testid="seg-p" className="text-regular-strong text-primary">
                {result.pBreakpoint < 1e-4 && result.pBreakpoint > 0
                  ? result.pBreakpoint.toExponential(2)
                  : result.pBreakpoint.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="seg-insert-btn"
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
