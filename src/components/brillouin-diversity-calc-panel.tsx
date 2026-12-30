import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBrillouinDiversity, parseBrillouinText } from "../stats/column/brillouin-diversity-calc";
export function BrillouinDiversityCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 10 10 10");
  const result = useMemo(() => { const p = parseBrillouinText(raw); return p.ok ? computeBrillouinDiversity(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Integer Counts (&gt;=2 positive bins)</span><textarea data-testid="bril-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="bril-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bril-output">HB={result.hb.toFixed(3)} · E={result.evenness.toFixed(4)}</div>{onCreateTable && <Button data-testid="bril-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
