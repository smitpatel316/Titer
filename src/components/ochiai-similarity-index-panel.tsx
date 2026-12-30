import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOchiaiSimilarity, parseOchiaiText } from "../stats/column/ochiai-similarity-index";
export function OchiaiSimilarityIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 1 0 1\n1 0 1 1");
  const result = useMemo(() => { const p = parseOchiaiText(raw); return p.ok ? computeOchiaiSimilarity(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Sample A (line 1) &amp; Sample B (line 2)</span><textarea data-testid="och-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="och-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="och-output">Och={result.ochiai.toFixed(3)} · Jac={result.jaccard.toFixed(3)}</div>{onCreateTable && <Button data-testid="och-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
