// Spearman Footrule Rank Discrepancy Panel (Roadmap S2-319).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeSpearmanFootrule,
  parseFootrulePairsText,
} from "../stats/column/spearman-footrule-rank";

const DEFAULT_FOOTRULE = "1 1\n2 2\n3 3\n4 4\n5 5\n6 6\n7 7\n8 8";

export function SpearmanFootruleRankPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_FOOTRULE);
  const result = useMemo(() => {
    const parsed = parseFootrulePairsText(raw);
    return parsed.ok ? computeSpearmanFootrule(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired rows: x y (≥5 pairs)</span>
        <textarea data-testid="sfr-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="sfr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sfr-output">
            F={result.footrule.toFixed(1)} · Sim={result.normalizedSim.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="sfr-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
