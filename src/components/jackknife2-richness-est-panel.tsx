import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeJackknife2Richness, parseJackknife2Text } from "../stats/column/jackknife2-richness-est";
export function Jackknife2RichnessEstPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("20 6 2 10");
  const result = useMemo(() => { const p = parseJackknife2Text(raw); return p.ok ? computeJackknife2Richness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>S_obs, Q1, Q2, k (samples &gt;= 3)</span><textarea data-testid="jk2-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="jk2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="jk2-output">Jack2={result.jack2.toFixed(2)} · Jack1={result.jack1.toFixed(2)}</div>{onCreateTable && <Button data-testid="jk2-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
