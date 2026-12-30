import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRoutledgeBeta, parseRoutledgeText } from "../stats/column/routledge-beta-div";
export function RoutledgeBetaDivPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 15");
  const result = useMemo(() => { const p = parseRoutledgeText(raw); return p.ok ? computeRoutledgeBeta(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Total species S, overlapping pairs r</span><textarea data-testid="rou-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rou-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rou-output">bR={result.betaR.toFixed(4)} · frac={result.overlapFrac.toFixed(3)}</div>{onCreateTable && <Button data-testid="rou-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
