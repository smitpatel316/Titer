import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSorensenDiceOverlap, parseSorensenDiceText } from "../stats/column/sorensen-dice-overlap";
export function SorensenDiceOverlapPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 20 0 10\n10 10 20 0");
  const result = useMemo(() => { const p = parseSorensenDiceText(raw); return p.ok ? computeSorensenDiceOverlap(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Sample A (line 1) &amp; Sample B (line 2)</span><textarea data-testid="sd-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="sd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sd-output">Q={result.quantDice.toFixed(3)} · B={result.binaryDice.toFixed(3)}</div>{onCreateTable && <Button data-testid="sd-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
