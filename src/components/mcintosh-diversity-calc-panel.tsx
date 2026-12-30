import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMcIntoshDiversity, parseMcIntoshText } from "../stats/column/mcintosh-diversity-calc";
export function McIntoshDiversityCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("25 25 25 25");
  const result = useMemo(() => { const p = parseMcIntoshText(raw); return p.ok ? computeMcIntoshDiversity(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Weights (&gt;=2 positive, N&gt;1)</span><textarea data-testid="mc-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="mc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mc-output">D={result.dominance.toFixed(3)} · E={result.evenness.toFixed(4)}</div>{onCreateTable && <Button data-testid="mc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
