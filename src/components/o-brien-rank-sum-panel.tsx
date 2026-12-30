// O'Brien (1984) Global Multi-Endpoint Rank-Sum Panel (Roadmap S2-316).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeObrienRankSum,
  parseObrienMatrixText,
} from "../stats/column/o-brien-rank-sum";

const DEFAULT_OBRIEN = "0 1 2\n0 2 1\n0 3 3\n0 2 2\n1 10 12\n1 11 10\n1 9 13\n1 12 11";

export function OBrienRankSumPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_OBRIEN);
  const result = useMemo(() => {
    const parsed = parseObrienMatrixText(raw);
    return parsed.ok ? computeObrienRankSum(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows: group(0|1) e1 e2 ... (≥4 per group, ≥2 endpoints)</span>
        <textarea data-testid="ob-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ob-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ob-output">
            t={result.tStat.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="ob-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
