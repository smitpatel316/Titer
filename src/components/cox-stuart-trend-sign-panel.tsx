// Cox-Stuart Exact Binomial Trend Sign Test Panel (Roadmap S2-293).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCoxStuartTrendSign,
  parseCoxStuartText,
} from "../stats/column/cox-stuart-trend-sign";

const DEFAULT_SERIES = "1 2 3 4 5 6 7 8 9 10 11 12 13 14";

export function CoxStuartTrendSignPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_SERIES);
  const result = useMemo(() => {
    const parsed = parseCoxStuartText(raw);
    return parsed.ok ? computeCoxStuartTrendSign(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Ordered Sequence (≥ 6 finite numbers)</span>
        <textarea data-testid="cs-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cs-output">
            n+={result.nPlus} · n−={result.nMinus} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="cs-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
