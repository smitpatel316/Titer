import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCicchettiFeinstein, parseCicchettiText } from "../stats/column/cicchetti-feinstein-ppos";
export function CicchettiFeinsteinPposPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("85 5 5 5");
  const result = useMemo(() => { const p = parseCicchettiText(raw); return p.ok ? computeCicchettiFeinstein(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input aria-label="2x2 counts a b c d" data-testid="cfp-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="cfp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cfp-output">Ppos={result.pPos.toFixed(4)} · Pneg={result.pNeg.toFixed(4)} · PI={result.prevalenceIndex.toFixed(4)} · BI={result.biasIndex.toFixed(4)}</div>{onCreateTable && <Button data-testid="cfp-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
