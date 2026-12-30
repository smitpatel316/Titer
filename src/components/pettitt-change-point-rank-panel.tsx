// Pettitt Nonparametric Single Change-Point Panel (Roadmap S2-289).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePettittChangePointRank,
  parsePettittSeriesText,
} from "../stats/column/pettitt-change-point-rank";

const DEFAULT_SERIES = "1 2 1 2 1 2 10 11 10 11 10 11";

export function PettittChangePointRankPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_SERIES);
  const result = useMemo(() => {
    const parsed = parsePettittSeriesText(raw);
    return parsed.ok ? computePettittChangePointRank(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Time-Ordered Series (≥ 6 finite numbers)</span>
        <textarea data-testid="pettitt-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="pettitt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pettitt-output">
            t*={result.tStar} · K_T={result.kT} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="pettitt-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
