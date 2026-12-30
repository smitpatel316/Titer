import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCosineSimilarity, parseCosineText } from "../stats/column/cosine-similarity-calc";
export function CosineSimilarityCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 2 3\n2 4 6");
  const result = useMemo(() => { const p = parseCosineText(raw); return p.ok ? computeCosineSimilarity(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Vector A (line 1) &amp; Vector B (line 2)</span><textarea data-testid="cos-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="cos-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cos-output">cos={result.cosineSim.toFixed(4)} · ang={result.angularDist.toFixed(4)}</div>{onCreateTable && <Button data-testid="cos-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
