import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChiSquareDivergence, parseChiSqDivText } from "../stats/column/chi-square-divergence";
export function ChiSquareDivergencePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40\n40 30 20 10");
  const result = useMemo(() => { const p = parseChiSqDivText(raw); return p.ok ? computeChiSquareDivergence(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Positive Distributions (P line 1, Q line 2)</span><textarea data-testid="csq-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="csq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="csq-output">χ²={result.pearsonChi2.toFixed(2)} · Δ={result.triangularDelta.toFixed(2)}</div>{onCreateTable && <Button data-testid="csq-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
