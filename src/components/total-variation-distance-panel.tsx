import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTotalVariationDistance, parseTotalVariationText } from "../stats/column/total-variation-distance";

export function TotalVariationDistancePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40\n40 30 20 10");
  const result = useMemo(() => { const p = parseTotalVariationText(raw); return p.ok ? computeTotalVariationDistance(p) : p; }, [raw]);
  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Two Distributions (P line 1, Q line 2)</span><textarea data-testid="tv-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
      {!result.ok ? <div role="alert" data-testid="tv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (
        <><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tv-output">TV={result.tvDistance.toFixed(2)} · Ov={result.overlap.toFixed(2)}</div>{onCreateTable && <Button data-testid="tv-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>
      )}
    </div>
  );
}
