import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCamargoEvenness, parseCamargoText } from "../stats/column/camargo-evenness-calc";
export function CamargoEvennessCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("25 25 25 25");
  const result = useMemo(() => { const p = parseCamargoText(raw); return p.ok ? computeCamargoEvenness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Weights (&gt;=2 positive bins)</span><textarea data-testid="cam-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="cam-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cam-output">E'={result.camargoE.toFixed(4)} · S={result.richnessS}</div>{onCreateTable && <Button data-testid="cam-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
