import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSimpsonEvenness, parseSimpsonEvennessText } from "../stats/column/simpson-evenness-calc";
export function SimpsonEvennessCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("25 25 25 25");
  const result = useMemo(() => { const p = parseSimpsonEvennessText(raw); return p.ok ? computeSimpsonEvenness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Weights (&gt;=2 positive bins)</span><textarea data-testid="se-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="se-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="se-output">E={result.evenness.toFixed(4)} · Inv={result.inverseSimpson.toFixed(2)}</div>{onCreateTable && <Button data-testid="se-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
