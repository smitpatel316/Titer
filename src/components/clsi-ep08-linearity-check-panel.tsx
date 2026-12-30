import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClsiEp08LinearityCheck, parseEp08PairsText } from "../stats/column/clsi-ep08-linearity-check";
export function ClsiEp08LinearityCheckPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20.1\n20 40.0\n40 79.8\n80 160.2");
  const result = useMemo(() => { const p = parseEp08PairsText(raw); return p.ok ? computeClsiEp08LinearityCheck(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Pairs (x y; ≥4 rows)</span><textarea data-testid="ep08-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ep08-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep08-output">Dev={result.maxRelDevPct.toFixed(2)}% · {result.verdict}</div>{onCreateTable && <Button data-testid="ep08-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
