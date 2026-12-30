import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSokalSneath5, parseSokalSneath5Text } from "../stats/column/sokal-sneath5-sim";
export function SokalSneath5SimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("9 1 1 9");
  const result = useMemo(() => { const p = parseSokalSneath5Text(raw); return p.ok ? computeSokalSneath5(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input data-testid="ss5-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ss5-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ss5-output">SS5={result.ss5Sim.toFixed(4)} · d={result.ss5Dist.toFixed(4)}</div>{onCreateTable && <Button data-testid="ss5-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
