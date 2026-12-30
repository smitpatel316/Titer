// Cucconi Two-Sample Location-and-Scale Rank Test Panel (Roadmap S2-284).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCucconiLocationScale,
  parseCucconiGroupsText,
} from "../stats/column/cucconi-location-scale";

const DEFAULT_GROUPS = "1 2 3 4 5 6\n10 11 12 13 14 15";

export function CucconiLocationScalePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_GROUPS);
  const result = useMemo(() => {
    const parsed = parseCucconiGroupsText(raw);
    return parsed.ok ? computeCucconiLocationScale(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Groups (line 1 = Group X, line 2 = Group Y)</span>
        <textarea data-testid="cuc-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cuc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cuc-output">
            C={result.cucconiC.toFixed(3)} · U={result.uStat.toFixed(2)} · V={result.vStat.toFixed(2)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="cuc-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
