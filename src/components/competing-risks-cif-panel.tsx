// Competing Risks Cumulative Incidence Panel (Roadmap S2-140).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCompetingRisksCif,
  parseCompetingRisksText,
  parseStrictFinite,
} from "../stats/survival/competing-risks-cif";

const DEFAULT_ROWS = [
  "3, 1, 0", "5, 1, 0", "7, 2, 0", "8, 1, 0", "10, 0, 0", "12, 1, 0", "14, 2, 0", "16, 0, 0",
  "4, 2, 1", "6, 2, 1", "9, 1, 1", "11, 2, 1", "13, 0, 1", "15, 1, 1", "17, 0, 1", "19, 0, 1",
].join("\n");

export function CompetingRisksCifPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);
  const [horizon, setHorizon] = useState("15");

  const result = useMemo(() => {
    const parsed = parseCompetingRisksText(text);
    if (!parsed.ok) return parsed;
    const h = parseStrictFinite(horizon);
    if (h === null) return { ok: false as const, error: "Evaluation horizon must be a finite number." };
    return computeCompetingRisksCif({ rows: parsed.rows, horizon: h });
  }, [text, horizon]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Competing Risks CIF (Aalen–Johansen & Fine–Gray Test)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · {result.primaryEvents} primary · {result.competingEvents} competing
          </span>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2">
        <label className="col-span-3 flex flex-col gap-1 text-secondary">
          <span>Rows (time, status 0/1/2, group 0/1)</span>
          <textarea
            data-testid="cr-data-input"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Horizon (t)</span>
          <input
            data-testid="cr-horizon"
            value={horizon}
            onChange={(e) => setHorizon(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="cr-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">CIF₁ Grp 0</div>
              <div data-testid="cr-cif0" className="text-regular-strong text-primary">
                {(100 * result.cif1Group0).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">CIF₁ Grp 1</div>
              <div data-testid="cr-cif1" className="text-regular-strong text-primary">
                {(100 * result.cif1Group1).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Score χ²</div>
              <div data-testid="cr-chi" className="text-regular-strong text-primary">
                {result.chiSq.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="cr-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Naive 1−KM (Event 1): {(100 * result.naiveKm1Group0).toFixed(1)}% vs {(100 * result.naiveKm1Group1).toFixed(1)}%
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="cr-insert-btn"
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
