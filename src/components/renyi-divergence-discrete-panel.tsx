import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRenyiDivergenceDiscrete, parseRenyiDivText } from "../stats/column/renyi-divergence-discrete";
export function RenyiDivergenceDiscretePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40\n25 25 25 25");
  const result = useMemo(() => { const p = parseRenyiDivText(raw); return p.ok ? computeRenyiDivergenceDiscrete(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Distributions P (line 1) &amp; Q (line 2), α=2</span><textarea data-testid="rdiv-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rdiv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rdiv-output">D2={result.dAlphaNats.toFixed(4)} · BCd={result.bhattacharyyaDiv.toFixed(4)}</div>{onCreateTable && <Button data-testid="rdiv-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
