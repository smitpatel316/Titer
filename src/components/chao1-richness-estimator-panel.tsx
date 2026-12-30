import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChao1Richness, parseChao1CountsText } from "../stats/column/chao1-richness-estimator";
export function Chao1RichnessEstimatorPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 1 1 1 2 2 5 12 28");
  const result = useMemo(() => { const p = parseChao1CountsText(raw); return p.ok ? computeChao1Richness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Species / Taxon Integer Counts (&gt;=2 bins)</span><textarea data-testid="chao-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="chao-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="chao-output">Chao1={result.chao1.toFixed(2)} · Comp={result.completenessPct.toFixed(1)}%</div>{onCreateTable && <Button data-testid="chao-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
