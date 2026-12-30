import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRaoQ, parseRaoText } from "../stats/column/rao-quadratic-entropy";
export function RaoQuadraticEntropyPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 30\n0 0.5 1\n0.5 0 0.8\n1 0.8 0");
  const result = useMemo(() => { const p = parseRaoText(raw); return p.ok ? computeRaoQ(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Line 1: Abundances · Optional SxS Distance Matrix</span><textarea data-testid="rao-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rao-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rao-output">Q={result.raoQ.toFixed(4)} · GS={result.giniSimpson.toFixed(4)}</div>{onCreateTable && <Button data-testid="rao-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
