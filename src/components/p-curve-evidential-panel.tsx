// P-Curve Evidential Value Panel (Roadmap S2-146).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePCurveEvidential,
  parsePValueList,
} from "../stats/column/p-curve-evidential";

const DEFAULT_P = "0.001, 0.002, 0.004, 0.007, 0.009, 0.015, 0.021, 0.038";

export function PCurveEvidentialPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_P);

  const result = useMemo(() => {
    const parsed = parsePValueList(text);
    if (!parsed.ok) return parsed;
    return computePCurveEvidential(parsed.values);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          P-Curve Evidential Value & Right-Skewness Test
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.kSignificant} significant of {result.totalInput} total
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Study p-values (comma/space separated, strictly in 0–1)</span>
        <textarea
          data-testid="pcurve-input"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="pcurve-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="pcurve-verdict" className="text-regular-strong text-primary">
                {result.verdict}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Full Stouffer Z</div>
              <div data-testid="pcurve-z" className="text-regular-strong text-primary">
                {result.fullZ.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Full p</div>
              <div className="text-regular-strong text-primary">
                {result.fullP < 1e-4 ? result.fullP.toExponential(1) : result.fullP.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Binomial (&lt; 0.025)</div>
              <div className="text-regular-strong text-primary">
                {result.kBelow025} / {result.kSignificant}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Bins (0.01–0.05): [{result.bins.join(", ")}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="pcurve-insert-btn"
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
