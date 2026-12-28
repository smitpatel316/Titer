// Bivariate Copula Dependence Panel (Roadmap S2-136).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitBivariateCopulas, parsePairText } from "../stats/xy/bivariate-copula-kendall";

const DEFAULT_DATA = [
  "1.0, 1.1", "1.4, 1.5", "1.8, 2.0", "2.2, 2.1",
  "2.6, 2.8", "3.0, 3.1", "3.5, 3.3", "4.0, 4.2",
  "4.6, 4.5", "5.2, 5.4", "6.0, 6.2", "6.8, 5.9", // one discordant pair: |tau|<1
].join("\n");

export function BivariateCopulaPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parsePairText(text);
    if (!parsed.ok) return parsed;
    return fitBivariateCopulas(parsed.xs, parsed.ys);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Bivariate Copula Dependence (Gaussian / Clayton / Gumbel)
        </h2>
        {result.ok && <span className="text-secondary">n = {result.n} pairs</span>}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired observations (x, y per line, n ≥ 8)</span>
        <textarea
          data-testid="cop-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="cop-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Kendall&apos;s τ</div>
              <div data-testid="cop-tau" className="text-regular-strong text-primary">
                {result.kendallTau.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Best Family (AIC)</div>
              <div data-testid="cop-best" className="text-regular-strong text-primary">
                {result.bestFamily}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Clayton λL</div>
              <div data-testid="cop-ll" className="text-regular-strong text-primary">
                {result.clayton ? result.clayton.lambdaLower.toFixed(3) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Gumbel λU</div>
              <div data-testid="cop-lu" className="text-regular-strong text-primary">
                {result.gumbel ? result.gumbel.lambdaUpper.toFixed(3) : "—"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Gaussian ρ = {result.gaussian.param.toFixed(3)} (AIC {result.gaussian.aic.toFixed(1)})
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="cop-insert-btn"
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
