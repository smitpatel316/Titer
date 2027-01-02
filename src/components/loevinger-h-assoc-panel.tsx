import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLoevingerH, parseLoevingerText } from "../stats/column/loevinger-h-assoc";
export function LoevingerHAssocPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2 18");
  const result = useMemo(() => { const p = parseLoevingerText(raw); return p.ok ? computeLoevingerH(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input aria-label="2x2 counts a b c d" data-testid="lha-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="lha-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lha-output">H={result.loevingerH.toFixed(4)} · Errors={String(result.guttmanErrors)}</div>{onCreateTable && <Button data-testid="lha-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
