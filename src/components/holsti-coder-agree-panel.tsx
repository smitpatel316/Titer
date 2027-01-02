import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHolstiAgree, parseHolstiText } from "../stats/column/holsti-coder-agree";
export function HolstiCoderAgreePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("40 45 55");
  const result = useMemo(() => { const p = parseHolstiText(raw); return p.ok ? computeHolstiAgree(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Agreed M, Coder 1 total N1, Coder 2 total N2</span><input aria-label="Agreed decisions M and coder totals N1 N2" data-testid="hca-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="hca-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hca-output">CR={result.holstiCR.toFixed(4)} · M={String(result.matches)}</div>{onCreateTable && <Button data-testid="hca-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
