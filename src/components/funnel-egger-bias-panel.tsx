// Funnel Plot Publication Bias Panel (Roadmap S2-144).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFunnelPublicationBias,
  parseFunnelStudiesText,
} from "../stats/column/funnel-egger-bias";

const DEFAULT_STUDIES = [
  "S1, 0.12, 0.08",
  "S2, 0.15, 0.10",
  "S3, 0.22, 0.14",
  "S4, 0.35, 0.20",
  "S5, 0.58, 0.28",
  "S6, 0.72, 0.35",
  "S7, 0.85, 0.42",
].join("\n");

export function FunnelEggerBiasPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_STUDIES);

  const result = useMemo(() => {
    const parsed = parseFunnelStudiesText(text);
    if (!parsed.ok) return parsed;
    return computeFunnelPublicationBias(parsed.studies);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Publication Bias (Egger, Begg–Mazumdar & Trim-and-Fill)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            k = {result.k} studies · I² = {result.i2Pct.toFixed(1)}%
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Studies (label, effect, SE)</span>
        <textarea
          data-testid="fun-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="fun-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Egger b₀</div>
              <div data-testid="fun-egger" className="text-regular-strong text-primary">
                {result.eggerIntercept.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Egger p</div>
              <div data-testid="fun-egger-p" className="text-regular-strong text-primary">
                {result.eggerP < 1e-4 ? result.eggerP.toExponential(1) : result.eggerP.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Begg τ</div>
              <div className="text-regular-strong text-primary">
                {result.beggTau.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Imputed k₀</div>
              <div data-testid="fun-k0" className="text-regular-strong text-primary">
                {result.k0Missing}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Pooled RE: {result.pooledRe.toFixed(3)} → Trim-and-Fill adjusted: {result.adjustedRe.toFixed(3)} ({result.trimSide})
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="fun-insert-btn"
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
