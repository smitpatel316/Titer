import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSmithWilsonEvenness, parseSmithWilsonText } from "../stats/column/smith-wilson-evenness";
export function SmithWilsonEvennessPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 10 10 10");
  const result = useMemo(() => { const p = parseSmithWilsonText(raw); return p.ok ? computeSmithWilsonEvenness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Abundances</span><textarea data-testid="sw-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="sw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sw-output">E_var={result.eVar.toFixed(4)} · Var={result.varLog.toFixed(4)}</div>{onCreateTable && <Button data-testid="sw-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
