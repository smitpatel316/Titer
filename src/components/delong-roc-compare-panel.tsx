// DeLong Paired ROC AUC Comparison Panel (Roadmap S2-115).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { compareRocDeLong, parseRocPairRows } from "../stats/column/delong-roc-compare";

const DEFAULT_DATA = [
  "label, scoreA, scoreB",
  "0, 0.12, 0.62",
  "0, 0.18, 0.35",
  "0, 0.25, 0.71",
  "0, 0.21, 0.44",
  "0, 0.30, 0.58",
  "0, 0.15, 0.29",
  "0, 0.28, 0.66",
  "0, 0.22, 0.41",
  "1, 0.82, 0.55",
  "1, 0.76, 0.42",
  "1, 0.91, 0.63",
  "1, 0.85, 0.38",
  "1, 0.79, 0.51",
  "1, 0.88, 0.47",
  "1, 0.93, 0.69",
  "1, 0.74, 0.45",
].join("\n");

export function DelongRocComparePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseRocPairRows(text);
    if (!parsed.ok) return parsed;
    return compareRocDeLong(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          DeLong Paired ROC AUC Comparison
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.nPos} positive · {result.nNeg} negative
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows: label (0/1), scoreA, scoreB</span>
        <textarea
          data-testid="dl-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="dl-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">AUC (A)</div>
              <div data-testid="dl-auca" className="text-regular-strong text-primary">
                {result.aucA.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">AUC (B)</div>
              <div data-testid="dl-aucb" className="text-regular-strong text-primary">
                {result.aucB.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ΔAUC (A − B)</div>
              <div data-testid="dl-diff" className="text-regular-strong text-primary">
                {result.diff.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">DeLong p</div>
              <div data-testid="dl-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              95% CI Δ: [{result.ciLow.toFixed(3)}, {result.ciHigh.toFixed(3)}] · z ={" "}
              {result.zStat.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="dl-insert-btn"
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
