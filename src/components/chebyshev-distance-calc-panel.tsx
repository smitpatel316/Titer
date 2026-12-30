import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChebyshevDistance, parseChebyshevText } from "../stats/column/chebyshev-distance-calc";
export function ChebyshevDistanceCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 2 3\n1 5 2");
  const result = useMemo(() => { const p = parseChebyshevText(raw); return p.ok ? computeChebyshevDistance(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Vector A (line 1) &amp; Vector B (line 2)</span><textarea data-testid="cheb-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="cheb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cheb-output">Linf={result.chebyshev.toFixed(2)} · L1={result.manhattan.toFixed(2)}</div>{onCreateTable && <Button data-testid="cheb-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
