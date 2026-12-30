import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDiceDistance, parseDiceDistText } from "../stats/column/dice-distance-calc";
export function DiceDistanceCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 2 4");
  const result = useMemo(() => { const p = parseDiceDistText(raw); return p.ok ? computeDiceDistance(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a (shared), b (unique A), c (unique B)</span><input data-testid="ddc-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ddc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ddc-output">d={result.diceDist.toFixed(4)} · s={result.diceSim.toFixed(4)}</div>{onCreateTable && <Button data-testid="ddc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
