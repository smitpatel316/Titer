import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIceRichness, parseIceText } from "../stats/column/ice-incidence-est";
export function IceIncidenceEstPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 1 2 2 3 5 11 12");
  const result = useMemo(() => { const p = parseIceText(raw); return p.ok ? computeIceRichness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Species Incidence Counts (k = 10)</span><textarea data-testid="ice-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ice-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ice-output">ICE={result.sIce.toFixed(2)} · C={result.cIce.toFixed(3)}</div>{onCreateTable && <Button data-testid="ice-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
