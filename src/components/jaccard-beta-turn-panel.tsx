import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeJaccardBeta, parseJaccardBetaText } from "../stats/column/jaccard-beta-turn";
export function JaccardBetaTurnPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 4 2");
  const result = useMemo(() => { const p = parseJaccardBetaText(raw); return p.ok ? computeJaccardBeta(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a (shared), b (unique 1), c (unique 2)</span><input data-testid="jbt-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="jbt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="jbt-output">JAC={result.betaJac.toFixed(4)} · JTU={result.betaJtu.toFixed(4)} · JNE={result.betaJne.toFixed(4)}</div>{onCreateTable && <Button data-testid="jbt-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
