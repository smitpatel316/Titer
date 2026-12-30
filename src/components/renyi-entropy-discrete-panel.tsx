import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRenyiEntropyDiscrete, parseRenyiText } from "../stats/column/renyi-entropy-discrete";
export function RenyiEntropyDiscretePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40");
  const result = useMemo(() => { const p = parseRenyiText(raw); return p.ok ? computeRenyiEntropyDiscrete(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Non-negative Weights (≥2 bins)</span><textarea data-testid="ren-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ren-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ren-output">H2={result.h2Bits.toFixed(3)} · Hill={result.hillDiversity.toFixed(2)}</div>{onCreateTable && <Button data-testid="ren-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
