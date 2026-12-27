// Gaussian GEE Exchangeable Panel (Roadmap S2-113).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitGeeExchangeable, parseGeeRows } from "../stats/grouped/gee-exchangeable-suite";

const DEFAULT_DATA = [
  "cluster, x, y",
  "C1, 0, 12.1",
  "C1, 1, 14.0",
  "C1, 2, 16.2",
  "C2, 0, 8.2",
  "C2, 1, 10.1",
  "C2, 2, 11.9",
  "C3, 0, 10.0",
  "C3, 1, 12.2",
  "C3, 2, 14.1",
  "C4, 0, 14.1",
  "C4, 1, 16.0",
  "C4, 2, 17.9",
  "C5, 0, 6.1",
  "C5, 1, 8.0",
  "C5, 2, 10.2",
  "C6, 0, 11.2",
  "C6, 1, 13.0",
  "C6, 2, 15.1",
].join("\n");

export function GeeExchangeablePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseGeeRows(text);
    if (!parsed.ok) return parsed;
    return fitGeeExchangeable(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          GEE Longitudinal / Clustered Regression (Exchangeable)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.nClusters} clusters · n = {result.n}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows: cluster, x, y</span>
        <textarea
          data-testid="gee-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="gee-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope (β₁)</div>
              <div data-testid="gee-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Robust SE</div>
              <div data-testid="gee-se" className="text-regular-strong text-primary">
                {result.robustSeSlope.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Working α (ICC)</div>
              <div data-testid="gee-alpha" className="text-regular-strong text-primary">
                {result.workingAlpha.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value (Wald)</div>
              <div data-testid="gee-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              95% CI [{result.ciLow.toFixed(3)}, {result.ciHigh.toFixed(3)}] · Naive SE ={" "}
              {result.naiveSeSlope.toFixed(4)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="gee-insert-btn"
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
