// Multinomial Logistic Regression Panel (Roadmap S2-135).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitMultinomialLogit, parseMultinomialText } from "../stats/xy/multinomial-logit-suite";

const DEFAULT_DATA = [
  "0.0, 0", "0.3, 0", "0.6, 0", "0.9, 0", "1.2, 0", "1.5, 1",
  "1.8, 0", "2.1, 1", "2.4, 1", "2.7, 1", "3.0, 1", "3.3, 1",
  "3.6, 2", "3.9, 1", "4.2, 2", "4.5, 2", "4.8, 2", "5.1, 2",
].join("\n");

export function MultinomialLogitPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseMultinomialText(text);
    if (!parsed.ok) return parsed;
    return fitMultinomialLogit(parsed.xs, parsed.ys);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Multinomial Logistic Regression (Softmax MLE)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · ref = {result.referenceLevel}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (x, integer class per line)</span>
        <textarea
          data-testid="mnl-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="mnl-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pseudo-R²</div>
              <div data-testid="mnl-r2" className="text-regular-strong text-primary">
                {result.pseudoR2.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Accuracy</div>
              <div data-testid="mnl-acc" className="text-regular-strong text-primary">
                {result.accuracyPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">AIC</div>
              <div data-testid="mnl-aic" className="text-regular-strong text-primary">
                {result.aic.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Classes</div>
              <div className="text-regular-strong text-primary">
                {result.levels.join(", ")}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Slopes β1: [{result.coefficients.map((c) => c.slope.toFixed(2)).join(", ")}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="mnl-insert-btn"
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
