// Fisher Linear Discriminant Analysis Panel (Roadmap S2-105).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitLinearDiscriminant, parseLdaRows } from "../stats/multiple/linear-discriminant-suite";

const DEFAULT_DATA = [
  "group, markerA, markerB",
  "Ctrl, 1.2, 2.1",
  "Ctrl, 1.8, 1.9",
  "Ctrl, 2.0, 2.4",
  "Ctrl, 1.5, 2.8",
  "Ctrl, 2.3, 2.0",
  "Ctrl, 1.7, 2.3",
  "Treat, 4.8, 5.2",
  "Treat, 5.2, 4.9",
  "Treat, 4.5, 5.6",
  "Treat, 5.4, 5.1",
  "Treat, 4.9, 4.7",
  "Treat, 5.1, 5.5",
].join("\n");

export function LinearDiscriminantPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseLdaRows(text);
    if (!parsed.ok) return parsed;
    return fitLinearDiscriminant(parsed.rows, parsed.featureNames);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Fisher Linear Discriminant Analysis (2-Class, LOO CV)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.classes[0]} (n={result.n0}) vs {result.classes[1]} (n={result.n1})
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows: label, x₁, x₂, … (2 classes, ≥3 each)</span>
        <textarea
          data-testid="lda-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="lda-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mahalanobis D²</div>
              <div data-testid="lda-d2" className="text-regular-strong text-primary">
                {result.mahalanobisD2.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wilks&apos; Λ</div>
              <div data-testid="lda-wilks" className="text-regular-strong text-primary">
                {result.wilksLambda.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value (F)</div>
              <div data-testid="lda-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LOO Accuracy</div>
              <div data-testid="lda-loo-acc" className="text-regular-strong text-primary">
                {result.looAccPct.toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Apparent accuracy: {result.apparentAccPct.toFixed(1)}% · Hotelling T² ={" "}
              {result.hotellingT2.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="lda-insert-btn"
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
