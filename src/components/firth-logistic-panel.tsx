// Firth Bias-Reduced Penalized Logistic Regression Panel (Roadmap S2-123).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitFirthLogistic, parseBinaryText } from "../stats/xy/firth-logistic-suite";

// Completely separated binary dataset where standard MLE diverges
const DEFAULT_DATA = [
  "1.0, 0",
  "1.5, 0",
  "2.0, 0",
  "2.5, 0",
  "3.0, 0",
  "3.5, 1",
  "4.0, 1",
  "4.5, 1",
  "5.0, 1",
  "5.5, 1",
].join("\n");

export function FirthLogisticPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseBinaryText(text);
    if (!parsed.ok) return parsed;
    return fitFirthLogistic(parsed.xs, parsed.ys);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Firth Penalized Logistic Regression
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · {result.completeSeparation ? "Complete separation" : "Overlapping"}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (x, binary y ∈ &#123;0, 1&#125; per line)</span>
        <textarea
          data-testid="firth-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="firth-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope (β1)</div>
              <div data-testid="firth-b1" className="text-regular-strong text-primary">
                {result.b1.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Odds Ratio</div>
              <div data-testid="firth-or" className="text-regular-strong text-primary">
                {result.oddsRatio.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Separation</div>
              <div data-testid="firth-sep" className="text-regular-strong text-primary">
                {result.completeSeparation ? "Yes" : "No"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wald p-value</div>
              <div data-testid="firth-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Intercept β0 = {result.b0.toFixed(3)} · SE(β1) = {result.seB1.toFixed(3)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="firth-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
