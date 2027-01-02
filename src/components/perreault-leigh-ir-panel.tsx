import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePerreaultLeigh, parsePerreaultLeighText } from "../stats/column/perreault-leigh-ir";
export function PerreaultLeighIrPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("36 40 2");
  const result = useMemo(() => { const p = parsePerreaultLeighText(raw); return p.ok ? computePerreaultLeigh(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Matches, Total, Categories (k &gt;= 2)</span><input aria-label="Matches total categories" data-testid="pli-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="pli-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pli-output">Ir={result.irIndex.toFixed(4)} · Po={result.pObserved.toFixed(4)}</div>{onCreateTable && <Button data-testid="pli-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
