// Fligner-Policello Shape-Free Two-Sample Rank Panel (Roadmap S2-295).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFlignerPolicelloRank,
  parseFpGroupsText,
} from "../stats/column/fligner-policello-rank";

const DEFAULT_GROUPS = "1 2 3 4 6 7\n5 8 9 10 11 12";

export function FlignerPolicelloRankPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_GROUPS);
  const result = useMemo(() => {
    const parsed = parseFpGroupsText(raw);
    return parsed.ok ? computeFlignerPolicelloRank(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Groups (line 1 = Group X, line 2 = Group Y; ≥ 4 each)</span>
        <textarea data-testid="fp-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="fp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fp-output">
            U_FP={result.uFp.toFixed(3)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="fp-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
