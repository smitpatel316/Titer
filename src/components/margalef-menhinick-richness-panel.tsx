import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMargalefMenhinick, parseMargalefCountsText } from "../stats/column/margalef-menhinick-richness";
export function MargalefMenhinickRichnessPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30 40");
  const result = useMemo(() => { const p = parseMargalefCountsText(raw); return p.ok ? computeMargalefMenhinick(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Integer Counts (&gt;=2 positive)</span><textarea data-testid="mmr-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="mmr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mmr-output">Marg={result.margalef.toFixed(3)} · Menh={result.menhinick.toFixed(3)}</div>{onCreateTable && <Button data-testid="mmr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
