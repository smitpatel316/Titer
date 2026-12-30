// Conover Squared-Ranks Variance Homogeneity Panel (Roadmap S2-286).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeConoverSquaredRanks,
  parseConoverGroupsText,
} from "../stats/grouped/conover-squared-ranks";

const DEFAULT_GROUPS = "10 10.1 9.9 10.2 9.8 10\n1 5 10 15 20 25";

export function ConoverSquaredRanksPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_GROUPS);
  const result = useMemo(() => {
    const parsed = parseConoverGroupsText(raw);
    return parsed.ok ? computeConoverSquaredRanks(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (one line per group, ≥ 3 finite numbers each)</span>
        <textarea data-testid="conover-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="conover-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="conover-output">
            T={result.statT.toFixed(3)} (df={result.df}) · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="conover-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
