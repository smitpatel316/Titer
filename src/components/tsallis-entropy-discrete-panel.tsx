import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTsallisEntropyDiscrete, parseTsallisText } from "../stats/column/tsallis-entropy-discrete";
export function TsallisEntropyDiscretePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40");
  const result = useMemo(() => { const p = parseTsallisText(raw); return p.ok ? computeTsallisEntropyDiscrete(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Non-negative Weights (≥2 bins, q=1.5)</span><textarea data-testid="tsa-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="tsa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tsa-output">Sq={result.sqNats.toFixed(3)} · Norm={result.normalized.toFixed(3)}</div>{onCreateTable && <Button data-testid="tsa-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
