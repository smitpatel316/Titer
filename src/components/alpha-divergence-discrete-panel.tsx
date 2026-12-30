import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAlphaDivergenceDiscrete, parseAlphaDivText } from "../stats/column/alpha-divergence-discrete";
export function AlphaDivergenceDiscretePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40\n25 25 25 25");
  const result = useMemo(() => { const p = parseAlphaDivText(raw); return p.ok ? computeAlphaDivergenceDiscrete(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Distributions P (line 1) &amp; Q (line 2), α=0.5</span><textarea data-testid="adiv-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="adiv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="adiv-output">Da={result.dAlphaNats.toFixed(4)} · BC={result.bhattacharyya.toFixed(4)}</div>{onCreateTable && <Button data-testid="adiv-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
