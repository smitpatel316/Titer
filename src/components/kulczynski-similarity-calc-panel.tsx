import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKulczynskiSimilarity, parseKulczynskiText } from "../stats/column/kulczynski-similarity-calc";
export function KulczynskiSimilarityCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 0\n10 10 20");
  const result = useMemo(() => { const p = parseKulczynskiText(raw); return p.ok ? computeKulczynskiSimilarity(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Sample A (line 1) &amp; Sample B (line 2)</span><textarea data-testid="kulc-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="kulc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kulc-output">Q={result.quantKulc.toFixed(3)} · B={result.binaryKulc.toFixed(3)}</div>{onCreateTable && <Button data-testid="kulc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
