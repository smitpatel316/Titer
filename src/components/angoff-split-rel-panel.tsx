import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAngoffSplit, parseAngoffSplitText } from "../stats/column/angoff-split-rel";
export function AngoffSplitRelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("9 16 10");
  const result = useMemo(() => { const p = parseAngoffSplitText(raw); return p.ok ? computeAngoffSplit(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Half variances &amp; covariance: var1 var2 cov12</span><input aria-label="Half variances and covariance var1 var2 cov12" data-testid="asr-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="asr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="asr-output">r_AF={result.angoffRel.toFixed(4)} · VarT={result.varTotal === null ? "undefined (overflow)" : result.varTotal.toFixed(2)}</div>{onCreateTable && <Button data-testid="asr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
