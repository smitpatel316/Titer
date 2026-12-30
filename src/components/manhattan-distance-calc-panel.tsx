import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeManhattanDistance, parseManhattanText } from "../stats/column/manhattan-distance-calc";
export function ManhattanDistanceCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 2 3\n2 4 6");
  const result = useMemo(() => { const p = parseManhattanText(raw); return p.ok ? computeManhattanDistance(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Vector A (line 1) &amp; Vector B (line 2)</span><textarea data-testid="manh-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="manh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="manh-output">L1={result.manhattan.toFixed(2)} · MAD={result.mad.toFixed(2)}</div>{onCreateTable && <Button data-testid="manh-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
