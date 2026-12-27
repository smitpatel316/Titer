// Collinearity (VIF) & Ridge Regression Panel (Roadmap S2-74).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRidgeCollinearity,
  parseMultipleRegressionTable,
} from "../stats/multiple/ridge-collinearity";

// Strongly collinear X1 & X2 (VIF > 50), orthogonal X3
const DEFAULT_DATA = [
  "y, x1, x2, x3",
  "3.2, 1.0, 1.04, 1",
  "4.9, 2.0, 1.97, -1",
  "7.1, 3.0, 3.06, 1",
  "8.8, 4.0, 3.92, -1",
  "11.2, 5.0, 5.05, 1",
  "12.9, 6.0, 5.95, -1",
  "15.1, 7.0, 7.08, 1",
  "16.8, 8.0, 7.93, -1",
  "19.3, 9.0, 9.02, 1",
  "20.7, 10.0, 10.07, -1",
].join("\n");

export function RidgeCollinearityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_DATA);
  const [lambdaText, setLambdaText] = useState("");

  const result = useMemo(() => {
    const parsed = parseMultipleRegressionTable(dataText);
    if (!parsed.ok) return parsed;
    let lambda: number | undefined;
    if (lambdaText.trim() !== "") {
      const val = Number(lambdaText);
      if (!Number.isFinite(val)) {
        return { ok: false as const, error: "Ridge λ must be a valid finite number >= 0." };
      }
      lambda = val;
    }
    return computeRidgeCollinearity({
      y: parsed.y,
      x: parsed.x,
      featureNames: parsed.featureNames,
      lambda,
    });
  }, [dataText, lambdaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Collinearity (VIF) &amp; Ridge Regression (GCV)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>λ penalty</span>
          <input
            data-testid="rc-lambda-input"
            placeholder="auto (GCV)"
            value={lambdaText}
            onChange={(e) => setLambdaText(e.target.value)}
            className="w-24 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Data (optional header, columns: y, x1, x2, ...)</span>
        <textarea
          data-testid="rc-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="rc-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Max VIF</div>
              <div data-testid="rc-max-vif" className="text-regular-strong text-primary">
                {result.maxVif.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Condition #</div>
              <div data-testid="rc-cond" className="text-regular-strong text-primary">
                {result.conditionNumber.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">λ used</div>
              <div data-testid="rc-lambda" className="text-regular-strong text-primary">
                {result.lambdaUsed.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Ridge R²</div>
              <div data-testid="rc-r2" className="text-regular-strong text-primary">
                {result.r2.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded border border-separator">
            <table className="w-full text-left text-micro">
              <thead className="bg-control text-secondary">
                <tr>
                  {result.tableData.columns.map((c) => (
                    <th key={c} className="px-2 py-1 font-medium">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.tableData.rows.map((row, idx) => (
                  <tr key={idx} className="border-t border-separator">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-2 py-1 font-mono text-primary">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="rc-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
