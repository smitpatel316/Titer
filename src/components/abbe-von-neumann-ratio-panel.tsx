// Abbe / von Neumann Successive-Difference Drift Panel (Roadmap S2-321).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAbbeVonNeumannRatio,
  parseAbbeSeriesText,
} from "../stats/column/abbe-von-neumann-ratio";

const DEFAULT_ABBE = "1 2 3 4 5 6 7 8 9 10";

export function AbbeVonNeumannRatioPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_ABBE);
  const result = useMemo(() => {
    const parsed = parseAbbeSeriesText(raw);
    return parsed.ok ? computeAbbeVonNeumannRatio(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Ordered Series (≥5 finite observations)</span>
        <textarea data-testid="abbe-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="abbe-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="abbe-output">
            η={result.eta.toFixed(2)} · R={result.abbeR.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="abbe-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
