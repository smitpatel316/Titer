// Cochran's C Outlier-Variance Test Panel (Roadmap S2-305).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCochranCOutlierVar,
  parseCochranGroupsText,
} from "../stats/column/cochran-c-outlier-var";

const DEFAULT_COCHRAN = "10 11 10 9\n12 11 13 12\n2 10 18 26";

export function CochranCOutlierVarPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_COCHRAN);
  const result = useMemo(() => {
    const parsed = parseCochranGroupsText(raw);
    return parsed.ok ? computeCochranCOutlierVar(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Groups (one line per group; ≥ 3 values each)</span>
        <textarea data-testid="cc-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cc-output">
            C={result.cStat.toFixed(3)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="cc-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
