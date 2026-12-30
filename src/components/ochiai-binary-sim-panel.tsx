import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOchiaiBinary, parseOchiaiBinaryText } from "../stats/column/ochiai-binary-sim";
export function OchiaiBinarySimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("9 7 7");
  const result = useMemo(() => { const p = parseOchiaiBinaryText(raw); return p.ok ? computeOchiaiBinary(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a (shared), b (unique A), c (unique B)</span><input data-testid="obs-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="obs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="obs-output">O={result.ochiaiSim.toFixed(4)} · d={result.ochiaiDist.toFixed(4)}</div>{onCreateTable && <Button data-testid="obs-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
