import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLivingstonK2, parseLivingstonText } from "../stats/column/livingston-k2-rel";
export function LivingstonK2RelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("0.8 16 80 76");
  const result = useMemo(() => { const p = parseLivingstonText(raw); return p.ok ? computeLivingstonK2(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>r_xx, Var_X, Mean, Cutoff C</span><input aria-label="Reliability variance mean and cutoff" data-testid="lkr-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="lkr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lkr-output">k^2={result.k2.toFixed(4)} · |M-C|={result.deltaAbs.toFixed(2)}</div>{onCreateTable && <Button data-testid="lkr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
