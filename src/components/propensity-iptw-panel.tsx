// Propensity Score & Stabilized IPTW Panel (Roadmap S2-109).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitPropensityIptw, parseIptwRows } from "../stats/multiple/propensity-iptw-suite";

// Confounded cohort: true ATE = 2.0, X increases both P(T=1) and Y
const DEFAULT_DATA = [
  "treat, outcome, age_z",
  "0, 7.1, -1.6",
  "0, 8.2, -1.2",
  "0, 8.8, -0.9",
  "0, 9.4, -0.7",
  "0, 10.1, -0.4",
  "0, 10.9, -0.1",
  "0, 11.4, 0.2",
  "0, 12.1, 0.5",
  "0, 12.8, 0.9",
  "1, 10.4, -0.8",
  "1, 11.1, -0.4",
  "1, 11.9, -0.1",
  "1, 12.6, 0.2",
  "1, 13.3, 0.5",
  "1, 13.9, 0.8",
  "1, 14.7, 1.1",
  "1, 15.3, 1.4",
  "1, 15.8, 1.7",
].join("\n");

export function PropensityIptwPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseIptwRows(text);
    if (!parsed.ok) return parsed;
    return fitPropensityIptw(parsed.rows, parsed.covNames);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Propensity Score &amp; Stabilized IPTW (ATE)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.balancedAfter ? "Balanced (SMD < 0.1)" : "Residual imbalance"}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows: treat (0/1), outcome, covariate₁, [covariate₂…]</span>
        <textarea
          data-testid="iptw-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="iptw-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">IPTW ATE</div>
              <div data-testid="iptw-ate" className="text-regular-strong text-primary">
                {result.ate.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Naive Diff</div>
              <div data-testid="iptw-naive" className="text-regular-strong text-primary">
                {result.naiveDiff.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Max SMD (Before)</div>
              <div data-testid="iptw-smd-before" className="text-regular-strong text-primary">
                {result.maxSmdBefore.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Max SMD (After)</div>
              <div data-testid="iptw-smd-after" className="text-regular-strong text-primary">
                {result.maxSmdAfter.toFixed(3)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              95% CI [{result.ciLow.toFixed(2)}, {result.ciHigh.toFixed(2)}] · p ={" "}
              {result.pValue.toFixed(4)} · ESS = {result.essTreated.toFixed(1)}/
              {result.essControl.toFixed(1)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="iptw-insert-btn"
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
