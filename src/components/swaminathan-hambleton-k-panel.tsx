import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSwaminathanK, parseSwaminathanText } from "../stats/column/swaminathan-hambleton-k";
export function SwaminathanHambletonKPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("70 5 5 20");
  const result = useMemo(() => { const p = parseSwaminathanText(raw); return p.ok ? computeSwaminathanK(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Mastery table: mm mn nm nn</span><input aria-label="Test retest mastery counts mm mn nm nn" data-testid="shk-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="shk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="shk-output">Po={result.pConsistency.toFixed(4)} · km={result.kappaMastery.toFixed(4)} · Pc={result.pChance.toFixed(4)}</div>{onCreateTable && <Button data-testid="shk-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
