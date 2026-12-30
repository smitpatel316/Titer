import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRarefactionRichness, parseRarefactionText } from "../stats/column/rarefaction-expected-richness";
export function RarefactionExpectedRichnessPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40");
  const result = useMemo(() => { const p = parseRarefactionText(raw); return p.ok ? computeRarefactionRichness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Integer Counts (m = N/2)</span><textarea data-testid="rar-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rar-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rar-output">ES={result.expectedRichness.toFixed(3)} · m={result.subsampleM}</div>{onCreateTable && <Button data-testid="rar-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
