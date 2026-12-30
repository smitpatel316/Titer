import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGowerDist, parseGowerText } from "../stats/column/gowers-distance-calc";
export function GowersDistanceCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30\n12 24 25\n20 40 50");
  const result = useMemo(() => { const p = parseGowerText(raw); return p.ok ? computeGowerDist(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>3 Lines: Vector A, Vector B, Feature Ranges</span><textarea data-testid="gow-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="gow-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gow-output">G={result.gowerDist.toFixed(4)} · S={result.gowerSim.toFixed(4)}</div>{onCreateTable && <Button data-testid="gow-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
