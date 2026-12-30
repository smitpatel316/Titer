// CLSI EP27 / Consensus Glucose Error Grid Panel (Roadmap S2-306).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp27ErrorGrid,
  parseEp27PairsText,
} from "../stats/xy/clsi-ep27-error-grid";

const DEFAULT_EP27 = "65 62\n95 102\n140 135\n210 225\n300 280";

export function ClsiEp27ErrorGridPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_EP27);
  const result = useMemo(() => {
    const parsed = parseEp27PairsText(raw);
    return parsed.ok ? computeClsiEp27ErrorGrid(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Paired Glucose Values (≥ 5 rows: reference test mg/dL)</span>
        <textarea data-testid="ep27-input" rows={5} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep27-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep27-output">
            ZoneA={result.pctA.toFixed(0)}% · ISO={result.isoPassPct.toFixed(0)}%
          </div>
          {onCreateTable && (
            <Button data-testid="ep27-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
