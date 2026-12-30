import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTsallisDivergenceDiscrete, parseTsallisDivText } from "../stats/column/tsallis-divergence-discrete";
export function TsallisDivergenceDiscretePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40\n25 25 25 25");
  const result = useMemo(() => { const p = parseTsallisDivText(raw); return p.ok ? computeTsallisDivergenceDiscrete(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Distributions P (line 1) &amp; Q (line 2), q=1.5</span><textarea data-testid="tdiv-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="tdiv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tdiv-output">Dq={result.dqForward.toFixed(4)} · Asym={result.asymmetry.toFixed(4)}</div>{onCreateTable && <Button data-testid="tdiv-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
