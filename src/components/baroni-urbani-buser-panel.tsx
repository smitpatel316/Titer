import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBubSim, parseBubText } from "../stats/column/baroni-urbani-buser";
export function BaroniUrbaniBuserPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 2 2 6");
  const result = useMemo(() => { const p = parseBubText(raw); return p.ok ? computeBubSim(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Binary 2x2 Counts: a b c d</span><input data-testid="bub-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="bub-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bub-output">BUB={result.bubSim.toFixed(4)} · d={result.bubDist.toFixed(4)}</div>{onCreateTable && <Button data-testid="bub-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
