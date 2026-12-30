import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWilliamsBeta, parseWilliamsText } from "../stats/column/williams-beta-turn";
export function WilliamsBetaTurnPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("24 10 12 14");
  const result = useMemo(() => { const p = parseWilliamsText(raw); return p.ok ? computeWilliamsBeta(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Gamma followed by site alphas</span><textarea data-testid="wil-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="wil-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wil-output">bm3={result.betaMinus3.toFixed(4)} · comp={result.betaGl}</div>{onCreateTable && <Button data-testid="wil-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
