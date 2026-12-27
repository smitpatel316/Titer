// Censored Weibull AFT & Reliability Panel (Roadmap S2-99).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitWeibullReliability,
  parseSurvivalRows,
} from "../stats/survival/weibull-aft-reliability";

const DEFAULT_DATA = [
  "time, event",
  "18.5, 1",
  "24.1, 1",
  "27.3, 1",
  "30.8, 1",
  "33.2, 0",
  "35.6, 1",
  "38.9, 1",
  "41.4, 1",
  "44.0, 0",
  "47.2, 1",
  "50.5, 1",
  "54.8, 1",
].join("\n");

export function WeibullAftPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseSurvivalRows(text);
    if (!parsed.ok) return parsed;
    return fitWeibullReliability(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Weibull Reliability &amp; Hazard-Shape MLE (Right-Censored)
        </h2>
        {result.ok && (
          <span data-testid="wb-regime" className="rounded bg-control px-2 py-0.5 text-secondary">
            {result.hazardRegime}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Survival rows: time, event (1 = failed, 0 = censored)</span>
        <textarea
          data-testid="wb-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="wb-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Shape (k)</div>
              <div data-testid="wb-shape" className="text-regular-strong text-primary">
                {result.shapeK.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Scale (λ)</div>
              <div data-testid="wb-scale" className="text-regular-strong text-primary">
                {result.scaleLambda.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">B10 Life</div>
              <div data-testid="wb-b10" className="text-regular-strong text-primary">
                {result.b10Life.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Median Life</div>
              <div data-testid="wb-median" className="text-regular-strong text-primary">
                {result.medianLife.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              n = {result.n} ({result.events} events, {result.censored} censored) · LRT vs Exp ={" "}
              {result.lrtStat.toFixed(2)} (p = {result.pLrtExp.toFixed(4)})
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="wb-insert-btn"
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
