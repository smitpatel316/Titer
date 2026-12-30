import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAnderbergDissim, parseAnderbergDissimText } from "../stats/column/anderberg-dissim";
export function AnderbergDissimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("12 2 2");
  const result = useMemo(() => { const p = parseAnderbergDissimText(raw); return p.ok ? computeAnderbergDissim(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a (shared), b (unique A), c (unique B)</span><input data-testid="adb-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="adb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="adb-output">A={result.andSim.toFixed(4)} · d={result.andDist.toFixed(4)}</div>{onCreateTable && <Button data-testid="adb-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
