import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHornOverlap, parseHornText } from "../stats/column/horn-overlap-index";
export function HornOverlapIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30\n10 20 30");
  const result = useMemo(() => { const p = parseHornText(raw); return p.ok ? computeHornOverlap(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Two Lines (Group A, Group B)</span><textarea data-testid="hrn-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="hrn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hrn-output">R0={result.hornR0.toFixed(4)} · JSD={result.jsDivergence.toFixed(4)}</div>{onCreateTable && <Button data-testid="hrn-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
