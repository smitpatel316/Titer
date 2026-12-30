import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHurlbertPie, parseHurlbertPieText } from "../stats/column/hurlbert-pie-calc";
export function HurlbertPieCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40");
  const result = useMemo(() => { const p = parseHurlbertPieText(raw); return p.ok ? computeHurlbertPie(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Integer Counts</span><textarea data-testid="pie-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="pie-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pie-output">PIE={result.pie.toFixed(4)} · ENS={result.effectiveSpecies === null ? "n/a" : result.effectiveSpecies.toFixed(2)}</div>{onCreateTable && <Button data-testid="pie-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
