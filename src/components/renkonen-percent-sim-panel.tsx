import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRenkonenSim, parseRenkonenText } from "../stats/column/renkonen-percent-sim";
export function RenkonenPercentSimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30\n10 20 30");
  const result = useMemo(() => { const p = parseRenkonenText(raw); return p.ok ? computeRenkonenSim(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Two Lines (Group A, Group B)</span><textarea data-testid="ren-input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ren-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ren-output">P={result.percentSim.toFixed(2)}%</div>{onCreateTable && <Button data-testid="ren-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
