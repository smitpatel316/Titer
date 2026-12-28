// Stratified Mantel-Haenszel Log-Rank Panel (Roadmap S2-138).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeStratifiedLogRank,
  parseStratifiedSurvivalText,
} from "../stats/survival/stratified-logrank-suite";

const DEFAULT_ROWS = [
  "10, 1, 0, A", "12, 1, 0, A", "14, 1, 0, A", "18, 0, 0, A",
  "3, 1, 1, A", "4, 1, 1, A", "6, 1, 1, A", "8, 1, 1, A",
  "15, 1, 0, B", "18, 1, 0, B", "20, 0, 0, B", "22, 0, 0, B",
  "5, 1, 1, B", "7, 1, 1, B", "9, 1, 1, B", "11, 1, 1, B",
].join("\n");

export function StratifiedLogRankPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);

  const result = useMemo(() => {
    const parsed = parseStratifiedSurvivalText(text);
    if (!parsed.ok) return parsed;
    return computeStratifiedLogRank(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Stratified Log-Rank Survival Test (Mantel–Haenszel)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · {result.strata.length} strata · {result.totalEvents} events
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows (time, event 0/1, group 0/1, stratum)</span>
        <textarea
          data-testid="slr-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="slr-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Peto HR (1 vs 0)</div>
              <div data-testid="slr-hr" className="text-regular-strong text-primary">
                {result.hazardRatio.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Chi-Square</div>
              <div data-testid="slr-chi" className="text-regular-strong text-primary">
                {result.chiSq.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="slr-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">O₁ − E₁</div>
              <div className="text-regular-strong text-primary">
                {result.obsMinusExp1.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              95% CI [{result.hrCiLow.toFixed(2)}, {result.hrCiHigh.toFixed(2)}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="slr-insert-btn"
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
