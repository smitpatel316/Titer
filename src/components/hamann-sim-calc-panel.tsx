import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHamannSim, parseHamannText } from "../stats/column/hamann-sim-calc";
export function HamannSimCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 2 2 6");
  const result = useMemo(() => { const p = parseHamannText(raw); return p.ok ? computeHamannSim(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Binary 2x2 Counts: a b c d</span><input data-testid="hmn-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="hmn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hmn-output">H={result.hamannH.toFixed(4)} · N={result.n === null ? ">1.79e308" : result.n}</div>{onCreateTable && <Button data-testid="hmn-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
