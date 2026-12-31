import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeJackknife1Richness, parseJackknife1Text } from "../stats/column/jackknife1-richness-est";
export function Jackknife1RichnessEstPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 1 2 5 10");
  const [k, setK] = useState("10");
  const result = useMemo(() => { const p = parseJackknife1Text(raw); return p.ok ? computeJackknife1Richness({ counts: p.counts, nSamples: Number(k) }) : p; }, [raw, k]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Incidence / Taxon Counts</span><textarea data-testid="jk1-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Samples k</span><input data-testid="jk1-k" value={k} onChange={(e) => setK(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="jk1-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="jk1-output">Jack1={result.jack1.toFixed(2)} · Comp={result.completenessPct.toFixed(1)}% · k={result.nSamples}</div>{onCreateTable && <Button data-testid="jk1-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
