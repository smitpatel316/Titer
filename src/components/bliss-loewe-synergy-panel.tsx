// Drug Combination Synergy (Bliss & HSA) Panel (Roadmap S2-141).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDrugSynergy,
  parseCombinationMatrixText,
} from "../stats/xy/bliss-loewe-synergy";

const DEFAULT_ROWS = [
  "1, 1, 0.20, 0.25, 0.58",
  "1, 5, 0.20, 0.45, 0.74",
  "5, 1, 0.40, 0.25, 0.72",
  "5, 5, 0.40, 0.45, 0.88",
  "10, 5, 0.50, 0.45, 0.91",
  "5, 10, 0.40, 0.55, 0.90",
].join("\n");

export function BlissLoeweSynergyPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);

  const result = useMemo(() => {
    const parsed = parseCombinationMatrixText(text);
    if (!parsed.ok) return parsed;
    return computeDrugSynergy(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Drug Combination Synergy (Bliss Independence & HSA)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} pairs · Verdict: {result.verdict}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows (doseA, doseB, effA, effB, effAB; fractional inhibition 0–1)</span>
        <textarea
          data-testid="syn-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="syn-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean Bliss Excess</div>
              <div data-testid="syn-bliss" className="text-regular-strong text-primary">
                {(100 * result.meanBlissExcess).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean HSA Excess</div>
              <div className="text-regular-strong text-primary">
                {(100 * result.meanHsaExcess).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="syn-verdict" className="text-regular-strong text-primary">
                {result.verdict}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="syn-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              95% CI [{(100 * result.ciLow).toFixed(1)}%, {(100 * result.ciHigh).toFixed(1)}%] · Max excess {(100 * result.maxBlissExcess).toFixed(1)}%
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="syn-insert-btn"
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
