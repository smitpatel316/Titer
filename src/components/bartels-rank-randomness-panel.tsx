// Bartels Rank Randomness Test Panel (Roadmap S2-287).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBartelsRankRandomness,
  parseSeriesText,
} from "../stats/column/bartels-rank-randomness";

const DEFAULT_SERIES = "1 2 3 4 5 6 7 8 9 10";

export function BartelsRankRandomnessPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_SERIES);
  const result = useMemo(() => {
    const parsed = parseSeriesText(raw);
    return parsed.ok ? computeBartelsRankRandomness(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Ordered Sequence (≥ 5 finite numbers)</span>
        <textarea data-testid="bartels-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bartels-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bartels-output">
            RVN={result.rvn.toFixed(3)} · z={result.zStat.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="bartels-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
