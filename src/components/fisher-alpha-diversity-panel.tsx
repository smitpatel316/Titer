import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFisherAlpha, parseFisherAlphaText } from "../stats/column/fisher-alpha-diversity";
export function FisherAlphaDiversityPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("40 20 10 5 3 2");
  const result = useMemo(() => { const p = parseFisherAlphaText(raw); return p.ok ? computeFisherAlpha(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Integer Counts (N &gt; S)</span><textarea data-testid="fa-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="fa-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fa-output">alpha={result.alpha.toFixed(3)} · x={result.xParam.toFixed(4)}</div>{onCreateTable && <Button data-testid="fa-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
