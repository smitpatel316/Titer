import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGiniSimpson, parseGiniSimpsonText } from "../stats/column/gini-simpson-index";
export function GiniSimpsonIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("25 25 25 25");
  const result = useMemo(() => { const p = parseGiniSimpsonText(raw); return p.ok ? computeGiniSimpson(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Non-negative Counts / Weights (&gt;=2 bins)</span><textarea data-testid="gs-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="gs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gs-output">GS={result.giniSimpson.toFixed(4)} · Inv={result.inverseSimpson.toFixed(2)}</div>{onCreateTable && <Button data-testid="gs-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
