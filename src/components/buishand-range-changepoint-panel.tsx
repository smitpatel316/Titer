// Buishand Range Change-Point Panel (Roadmap S2-311).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBuishandRangeChangepoint,
  parseBuishandSeriesText,
} from "../stats/column/buishand-range-changepoint";

const DEFAULT_BUISHAND = "10 10.5 9.8 10.2 10.1 15.1 14.9 15.3 15.0 14.8";

export function BuishandRangeChangepointPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_BUISHAND);
  const result = useMemo(() => {
    const parsed = parseBuishandSeriesText(raw);
    return parsed.ok ? computeBuishandRangeChangepoint(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Ordered Series (≥ 10 finite numbers)</span>
        <textarea data-testid="br-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="br-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="br-output">
            k*={result.changeIndex} · R={result.rStat.toFixed(2)} · Q={result.qStat.toFixed(2)}
          </div>
          {onCreateTable && (
            <Button data-testid="br-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
