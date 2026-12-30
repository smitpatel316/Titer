import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSimberloffRarefaction, parseSimberloffText } from "../stats/column/simberloff-rarefaction";
export function SimberloffRarefactionPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("50 30 15 5\n40");
  const result = useMemo(() => { const p = parseSimberloffText(raw); return p.ok ? computeSimberloffRarefaction(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Line 1: Species Counts · Line 2: Subsample m</span><textarea data-testid="srf-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="srf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="srf-output">E(S)={result.expectedRichness.toFixed(4)} · SE={result.seRichness.toFixed(4)}</div>{onCreateTable && <Button data-testid="srf-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
