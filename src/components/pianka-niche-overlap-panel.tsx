import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePiankaOverlap, parsePiankaText } from "../stats/column/pianka-niche-overlap";
export function PiankaNicheOverlapPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30\n10 20 30");
  const result = useMemo(() => { const p = parsePiankaText(raw); return p.ok ? computePiankaOverlap(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Two Lines (Group A, Group B)</span><textarea data-testid="pia-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="pia-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pia-output">Ojk={result.overlapOjk.toFixed(4)} · bins={result.nBins}</div>{onCreateTable && <Button data-testid="pia-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
