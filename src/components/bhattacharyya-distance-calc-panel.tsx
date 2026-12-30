// Bhattacharyya Distance Panel (Roadmap S2-342).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBhattacharyyaDistance,
  parseBhattacharyyaText,
} from "../stats/column/bhattacharyya-distance-calc";

const DEFAULT_BH = "10.0 10.5 11.2 10.8 11.0\n13.0 13.4 12.8 13.6 13.1";

export function BhattacharyyaDistanceCalcPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_BH);
  const result = useMemo(() => {
    const p = parseBhattacharyyaText(raw);
    return p.ok ? computeBhattacharyyaDistance(p) : p;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two Groups (line 1: A, line 2: B; ≥3 finite values each)</span>
        <textarea data-testid="bh-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bh-output">
            DB={result.distance.toFixed(2)} · BC={result.coefficient.toFixed(3)}
          </div>
          {onCreateTable && <Button data-testid="bh-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
