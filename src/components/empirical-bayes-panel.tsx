// Empirical Bayes Shrinkage Panel (Roadmap S2-126).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEmpiricalBayes,
  parseEbUnits,
} from "../stats/column/empirical-bayes-shrinkage";

const DEFAULT_UNITS = [
  "Site A, 1.2, 0.25",
  "Site B, 1.5, 0.30",
  "Site C, 0.9, 0.28",
  "Site D, 1.8, 0.35",
  "Site E, 3.8, 1.40",
].join("\n");

export function EmpiricalBayesPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_UNITS);

  const result = useMemo(() => {
    const parsed = parseEbUnits(text);
    if (!parsed.ok) return parsed;
    return computeEmpiricalBayes(parsed.units);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Normal–Normal Empirical Bayes Shrinkage
        </h2>
        {result.ok && <span className="text-secondary">k = {result.k} units</span>}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Units (Label, Estimate, SE per line)</span>
        <textarea
          data-testid="eb-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="eb-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Prior Mean (μ)</div>
              <div data-testid="eb-mu" className="text-regular-strong text-primary">
                {result.muPrior.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">τ² (between)</div>
              <div data-testid="eb-tau2" className="text-regular-strong text-primary">
                {result.tau2.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean Shrinkage</div>
              <div data-testid="eb-shrink" className="text-regular-strong text-primary">
                {(100 * result.meanShrinkage).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cochran Q</div>
              <div data-testid="eb-q" className="text-regular-strong text-primary">
                {result.cochranQ.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="eb-insert-btn"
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
