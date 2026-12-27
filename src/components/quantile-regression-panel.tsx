// Quantile Regression Panel (Roadmap S2-82).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitQuantileRegression,
  parseQuantilePoints,
} from "../stats/xy/quantile-regression";

const ERR = [0.1, -0.1, 0.05, -0.05, 0.1, -0.1, 0.05, -0.05, 0.1, -0.1];
const DEFAULT_ROWS = [
  ...Array.from({ length: 10 }, (_, i) => {
    const x = i + 1;
    return `${x}, ${(2 + 3 * x + ERR[i]).toFixed(2)}`;
  }),
  "11, 200.00",
].join("\n");
const DEFAULT_CSV = `X, Y\n${DEFAULT_ROWS}`;

export function QuantileRegressionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [tauText, setTauText] = useState("0.50");
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    if (tauText.trim() === "") {
      return { ok: false as const, error: "Quantile τ is required (0.05 to 0.95)." };
    }
    const tau = Number(tauText);
    if (!Number.isFinite(tau) || tau < 0.05 || tau > 0.95) {
      return { ok: false as const, error: "Quantile τ must be between 0.05 and 0.95." };
    }
    const parsed = parseQuantilePoints(dataText);
    if (!parsed.ok) return parsed;
    return fitQuantileRegression({
      points: parsed.points,
      tau,
      alpha: Number(alphaText),
    });
  }, [dataText, tauText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Quantile Regression (L1 Median &amp; τ-Quantile)
        </h2>
        <div className="flex gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>τ</span>
            <input
              data-testid="qr-tau-input"
              value={tauText}
              onChange={(e) => setTauText(e.target.value)}
              className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>α</span>
            <select
              data-testid="qr-alpha-select"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="0.05">0.05</option>
              <option value="0.01">0.01</option>
            </select>
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>X, Y pairs (one per line; optional header)</span>
        <textarea
          data-testid="qr-data-input"
          rows={6}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="qr-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Quantile Slope</div>
              <div data-testid="qr-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">OLS Slope</div>
              <div data-testid="qr-ols-slope" className="text-regular-strong text-primary">
                {result.olsSlope.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Intercept</div>
              <div data-testid="qr-intercept" className="text-regular-strong text-primary">
                {result.intercept.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pseudo R¹</div>
              <div data-testid="qr-r1" className="text-regular-strong text-primary">
                {result.pseudoR1.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="qr-insert-btn"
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
