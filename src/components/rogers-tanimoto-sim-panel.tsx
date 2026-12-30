import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRogersTanimoto, parseRogersTanimotoText } from "../stats/column/rogers-tanimoto-sim";
export function RogersTanimotoSimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 2 2 6");
  const result = useMemo(() => { const p = parseRogersTanimotoText(raw); return p.ok ? computeRogersTanimoto(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Binary 2x2 Counts: a b c d</span><input data-testid="rts-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rts-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rts-output">RT={result.rtSim.toFixed(4)} · d={result.rtDist.toFixed(4)}</div>{onCreateTable && <Button data-testid="rts-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
