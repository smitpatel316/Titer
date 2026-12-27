// Elastic Net Regularized Regression Panel (Roadmap S2-118).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitElasticNet,
  parseDesignMatrix,
  parseStrictFinite,
} from "../stats/multiple/elastic-net-regression";

// Last column is y ≈ 1 + 3*X1 - 2*X2 + noise (X3, X4 are noise predictors)
const DEFAULT_DATA = [
  "1.0, 0.2, 0.8, -0.5, 3.6",
  "2.0, 1.1, -0.4, 0.3, 4.9",
  "0.5, -0.6, 1.2, 0.9, 3.8",
  "-1.0, 0.4, -0.7, 0.2, -2.7",
  "1.5, 0.8, 0.1, -1.1, 3.9",
  "-0.5, -1.2, 0.5, 0.4, 1.8",
  "2.5, 0.3, -1.0, 0.7, 8.0",
  "-1.5, 0.9, 0.3, -0.8, -5.2",
  "0.2, 1.5, -0.2, 1.0, -1.3",
  "1.8, -0.3, 0.9, -0.1, 7.1",
  "-0.8, -0.5, -0.9, 0.6, -0.3",
  "0.9, 0.7, 0.4, -0.4, 2.2",
].join("\n");

export function ElasticNetPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [lambdaText, setLambdaText] = useState("0.2");
  const [alphaText, setAlphaText] = useState("1.0");

  const result = useMemo(() => {
    const lambda = parseStrictFinite(lambdaText);
    const alpha = parseStrictFinite(alphaText);
    if (lambda === null || alpha === null) {
      return { ok: false as const, error: "Lambda (λ) and Alpha (α) must be finite numbers." };
    }
    const parsed = parseDesignMatrix(text);
    if (!parsed.ok) return parsed;
    return fitElasticNet(parsed.X, parsed.y, lambda, alpha);
  }, [text, lambdaText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Elastic Net / Lasso / Ridge Regression
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · p = {result.p} · active = {result.nonZeroCount}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="col-span-2 flex flex-col gap-1 text-secondary">
          <span>Matrix rows (X1, ..., Xp, y)</span>
          <textarea
            data-testid="enet-data-input"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Penalty (λ ≥ 0)</span>
            <input
              data-testid="enet-lambda"
              value={lambdaText}
              onChange={(e) => setLambdaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Mix (α ∈ [0, 1])</span>
            <input
              data-testid="enet-alpha"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
        </div>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="enet-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²</div>
              <div data-testid="enet-r2" className="text-regular-strong text-primary">
                {result.r2.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">RMSE</div>
              <div data-testid="enet-rmse" className="text-regular-strong text-primary">
                {result.rmse.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">5-Fold CV RMSE</div>
              <div data-testid="enet-cv" className="text-regular-strong text-primary">
                {result.cvRmse !== null ? result.cvRmse.toFixed(3) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Active Predictors</div>
              <div data-testid="enet-nonzero" className="text-regular-strong text-primary">
                {result.nonZeroCount} / {result.p}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              β = [{result.coefficients.map((c) => c.toFixed(2)).join(", ")}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="enet-insert-btn"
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
