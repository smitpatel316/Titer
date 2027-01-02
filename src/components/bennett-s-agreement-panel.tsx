import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBennettS, parseBennettSText } from "../stats/column/bennett-s-agreement";
export function BennettSAgreementPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("36 40 2");
  const result = useMemo(() => { const p = parseBennettSText(raw); return p.ok ? computeBennettS(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Matches, Total, Categories (k &gt;= 2)</span><input aria-label="Matches total categories" data-testid="bsa-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="bsa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bsa-output">S={result.sScore.toFixed(4)} · Po={result.pObserved.toFixed(4)}</div>{onCreateTable && <Button data-testid="bsa-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
