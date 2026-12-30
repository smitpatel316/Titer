import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMorisitaHornOverlap, parseMorisitaHornText } from "../stats/column/morisita-horn-overlap";
export function MorisitaHornOverlapPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40\n12 18 32 38");
  const result = useMemo(() => { const p = parseMorisitaHornText(raw); return p.ok ? computeMorisitaHornOverlap(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Sample A (line 1) &amp; Sample B (line 2) counts</span><textarea data-testid="mho-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="mho-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mho-output">MH={result.overlap.toFixed(4)} · Dis={result.dissimilarity.toFixed(4)}</div>{onCreateTable && <Button data-testid="mho-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
