import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStilesAssoc, parseStilesText } from "../stats/column/stiles-assoc-index";
export function StilesAssocIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2 18");
  const result = useMemo(() => { const p = parseStilesText(raw); return p.ok ? computeStilesAssoc(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input aria-label="2x2 counts a b c d" data-testid="sai-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="sai-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sai-output">Stiles={result.stilesLog10.toFixed(4)} · {result.direction}</div>{onCreateTable && <Button data-testid="sai-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
