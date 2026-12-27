// Normal-Normal Empirical Bayes Shrinkage Panel (Roadmap S2-126).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEmpiricalBayes,
  parseEstimateText,
} from "../stats/multiple/empirical-bayes-shrinkage";

const DEFAULT_DATA = [
  "0.20, 0.10", "0.55, 0.15", "-0.10, 0.12", "0.90, 0.30",
  "0.35, 0.08", "0.05, 0.20", "0.60, 0.25", "0.30, 0.10",
].join("\n");

export function EmpiricalBayesPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const result = useMemo(() => {
    const parsed = parseEstimateText(text);
    if (!parsed.ok) return parsed;
    return computeEmpiricalBayes(parsed.estimates, parsed.ses);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Empirical Bayes Shrinkage (Normal–Normal)</h2>
        {result.ok && <span className="text-secondary">k = {result.k} units</span>}
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Estimates (estimate, SE per line)</span>
        <textarea data-testid="eb-data-input" rows={6} value={text} onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="eb-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pooled μ</div>
              <div data-testid="eb-mu" className="text-regular-strong text-primary">{result.mu.toFixed(3)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">τ (DL)</div>
              <div data-testid="eb-tau" className="text-regular-strong text-primary">{result.tau.toFixed(3)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">I²</div>
              <div data-testid="eb-i2" className="text-regular-strong text-primary">{result.i2Pct.toFixed(1)}%</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Q</div>
              <div data-testid="eb-q" className="text-regular-strong text-primary">{result.q.toFixed(2)}</div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-secondary">
                  <th className="py-1 pr-2">Unit</th><th className="py-1 pr-2">Estimate</th>
                  <th className="py-1 pr-2">B</th><th className="py-1 pr-2">Posterior</th><th className="py-1">95% CI</th>
                </tr>
              </thead>
              <tbody>
                {result.units.map((u, i) => (
                  <tr key={i} className="border-t border-separator">
                    <td className="py-1 pr-2">{i + 1}</td>
                    <td className="py-1 pr-2">{u.estimate.toFixed(3)} ± {u.se.toFixed(3)}</td>
                    <td className="py-1 pr-2">{u.shrinkage.toFixed(2)}</td>
                    <td className="py-1 pr-2" data-testid={i === 0 ? "eb-posterior-1" : undefined}>{u.posteriorMean.toFixed(3)}</td>
                    <td className="py-1">{u.ciLow.toFixed(3)} … {u.ciHigh.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>DerSimonian–Laird τ² · CIs conditional on μ, τ²</span>
            {onCreateTable && (
              <Button variant="accent" data-testid="eb-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
