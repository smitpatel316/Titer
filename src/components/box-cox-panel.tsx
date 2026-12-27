// Box–Cox & Yeo–Johnson Power Transformation Panel (Roadmap S2-98).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitPowerTransform,
  parseNumericSeries,
  type TransformMethod,
} from "../stats/xy/box-cox-yeo-johnson";

const DEFAULT_DATA =
  "1.1, 1.4, 1.8, 2.2, 2.7, 3.1, 3.8, 4.5, 5.4, 6.8, 8.2, 10.5, 13.4, 17.9, 24.6, 33.1, 48.2, 71.0, 104.5, 152.3";

export function BoxCoxPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [method, setMethod] = useState<TransformMethod>("box-cox");

  const result = useMemo(() => {
    const parsed = parseNumericSeries(text);
    if (!parsed.ok) return parsed;
    return fitPowerTransform(parsed.values, method);
  }, [text, method]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Box–Cox &amp; Yeo–Johnson Power Transform
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Method</span>
          <select
            data-testid="bc-method-select"
            value={method}
            onChange={(e) => setMethod(e.target.value as TransformMethod)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="box-cox">Box–Cox (y &gt; 0)</option>
            <option value="yeo-johnson">Yeo–Johnson (all y)</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Numeric observations (comma/space/newline separated, n ≥ 5)</span>
        <textarea
          data-testid="bc-data-input"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="bc-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Optimal λ̂</div>
              <div data-testid="bc-lambda" className="text-regular-strong text-primary">
                {result.lambdaHat.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">95% Profile CI</div>
              <div data-testid="bc-ci" className="text-regular-strong text-primary">
                [{result.ciLow.toFixed(2)}, {result.ciHigh.toFixed(2)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Recommended λ</div>
              <div data-testid="bc-rec" className="text-regular-strong text-primary">
                {result.recommendedLambda}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Jarque–Bera (Raw → Trans.)</div>
              <div data-testid="bc-jb" className="text-regular-strong text-primary">
                {result.jbBefore.toFixed(2)} → {result.jbAfter.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              n = {result.n} · p(JB) raw = {result.pJbBefore.toFixed(4)} → transformed ={" "}
              {result.pJbAfter.toFixed(4)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="bc-insert-btn"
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
