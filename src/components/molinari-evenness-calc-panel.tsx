import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMolinariEvenness, parseMolinariText } from "../stats/column/molinari-evenness-calc";
export function MolinariEvennessCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 10 10 10");
  const result = useMemo(() => { const p = parseMolinariText(raw); return p.ok ? computeMolinariEvenness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Abundances</span><textarea data-testid="mol-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="mol-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mol-output">G21={result.g21.toFixed(4)} · F21={result.f21.toFixed(4)}</div>{onCreateTable && <Button data-testid="mol-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
