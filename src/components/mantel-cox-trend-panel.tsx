// Mantel-Cox / Tarone Log-Rank Trend Panel (Roadmap S2-147).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMantelCoxTrend,
  parseTrendSurvivalText,
} from "../stats/survival/mantel-cox-trend";

const DEFAULT_ROWS = [
  "20, 1, 0", "24, 1, 0", "28, 0, 0", "32, 0, 0",
  "10, 1, 1", "14, 1, 1", "18, 1, 1", "22, 0, 1",
  "3, 1, 2", "5, 1, 2", "7, 1, 2", "9, 1, 2",
].join("\n");

export function MantelCoxTrendPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);

  const result = useMemo(() => {
    const parsed = parseTrendSurvivalText(text);
    if (!parsed.ok) return parsed;
    return computeMantelCoxTrend(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Mantel–Cox Log-Rank Test for Trend
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · {result.groups.length} groups · {result.events} events
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows (time, event 0/1, ordered group score)</span>
        <textarea
          data-testid="mct-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="mct-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Trend χ² (1 df)</div>
              <div data-testid="mct-chi" className="text-regular-strong text-primary">
                {result.chiSqTrend.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="mct-p" className="text-regular-strong text-primary">
                {result.pTrend < 1e-4 ? result.pTrend.toExponential(1) : result.pTrend.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Groups</div>
              <div className="text-regular-strong text-primary">
                {result.groups.map((g) => g.score).join(" < ")}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="mct-insert-btn"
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
