import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeForbesAssoc, parseForbesAssocText } from "../stats/column/forbes-assoc-index";
export function ForbesAssocIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("12 4 4 20");
  const result = useMemo(() => { const p = parseForbesAssocText(raw); return p.ok ? computeForbesAssoc(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input data-testid="fai-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="fai-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fai-output">F={result.forbesF.toFixed(4)}{result.log2Enrich !== null ? ` · log2F=${result.log2Enrich.toFixed(3)}` : ""}</div>{onCreateTable && <Button data-testid="fai-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
