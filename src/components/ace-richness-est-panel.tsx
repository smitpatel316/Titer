import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAceRichness, parseAceText } from "../stats/column/ace-richness-est";
export function AceRichnessEstPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("1 1 2 2 3 5 12 25 40");
  const result = useMemo(() => { const p = parseAceText(raw); return p.ok ? computeAceRichness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Integer Counts (k = 10)</span><textarea data-testid="ace-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ace-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ace-output">ACE={result.sAce.toFixed(2)} · C={result.cAce.toFixed(3)}</div>{onCreateTable && <Button data-testid="ace-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
