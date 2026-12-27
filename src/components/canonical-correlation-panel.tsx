// Two-Block Canonical Correlation Analysis Panel (Roadmap S2-111).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitCanonicalCorrelation, parseCcaRows } from "../stats/multiple/canonical-correlation-suite";

const DEFAULT_DATA = [
  "X1, X2, Y1, Y2",
  "-1.8, -0.5, -1.6, -1.2",
  "-1.3, 0.4, -1.0, -0.8",
  "-0.9, -0.7, -1.1, -0.9",
  "-0.5, 0.8, -0.2, -0.1",
  "-0.2, -0.4, -0.3, -0.5",
  "0.1, 0.6, 0.3, 0.4",
  "0.5, -0.8, 0.1, 0.0",
  "0.8, 0.3, 0.9, 0.7",
  "1.2, -0.2, 1.0, 1.1",
  "1.6, 0.9, 1.8, 1.5",
  "1.9, -0.5, 1.5, 1.2",
  "0.3, 0.1, 0.4, 0.2",
].join("\n");

export function CanonicalCorrelationPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseCcaRows(text);
    if (!parsed.ok) return parsed;
    return fitCanonicalCorrelation(parsed.matrix, parsed.colNames);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Canonical Correlation Analysis (2×2 Block CCA)
        </h2>
        {result.ok && <span className="text-secondary">n = {result.n} · df = {result.df}</span>}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Columns: X₁, X₂, Y₁, Y₂ (n ≥ 8)</span>
        <textarea
          data-testid="cca-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="cca-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Canonical r₁</div>
              <div data-testid="cca-r1" className="text-regular-strong text-primary">
                {result.rho1.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Canonical r₂</div>
              <div data-testid="cca-r2" className="text-regular-strong text-primary">
                {result.rho2.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wilks&apos; Λ</div>
              <div data-testid="cca-wilks" className="text-regular-strong text-primary">
                {result.wilksLambda.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Bartlett p</div>
              <div data-testid="cca-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              χ² = {result.chiSq.toFixed(2)} · U₁ = [{result.weightsX1[0].toFixed(2)},{" "}
              {result.weightsX1[1].toFixed(2)}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="cca-insert-btn"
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
