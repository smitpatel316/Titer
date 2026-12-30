import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChao2Richness, parseChao2Text } from "../stats/column/chao2-incidence-richness";
export function Chao2IncidenceRichnessPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("20 6 2 10");
  const result = useMemo(() => { const p = parseChao2Text(raw); return p.ok ? computeChao2Richness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>S_obs, Q1, Q2, T (samples)</span><textarea data-testid="c2-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="c2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="c2-output">Chao2={result.chao2.toFixed(2)} · BC={result.chao2Bc.toFixed(2)}</div>{onCreateTable && <Button data-testid="c2-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
