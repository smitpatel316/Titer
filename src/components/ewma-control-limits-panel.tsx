// EWMA Control Limits Panel (Roadmap S2-333).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEwmaControlLimits,
  parseEwmaSeriesText,
} from "../stats/column/ewma-control-limits";

const DEFAULT_EWMA = "10 10.2 10.5 11.2 12.8 14.5 15.0";

export function EwmaControlLimitsPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EWMA);
  const result = useMemo(() => {
    const parsed = parseEwmaSeriesText(raw);
    return parsed.ok ? computeEwmaControlLimits(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Ordered Observations (≥4 finite values, λ=0.2, L=2.7)</span>
        <textarea data-testid="ewma-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ewma-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ewma-output">
            z={result.lastZ.toFixed(2)} · OOC={result.firstOocIndex ?? "none"}
          </div>
          {onCreateTable && (
            <Button data-testid="ewma-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
