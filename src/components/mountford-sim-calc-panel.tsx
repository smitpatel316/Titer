import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMountfordSim, parseMountfordText } from "../stats/column/mountford-sim-calc";
export function MountfordSimCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 8 4");
  const result = useMemo(() => { const p = parseMountfordText(raw); return p.ok ? computeMountfordSim(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a (site A), b (site B), j (shared)</span><input data-testid="mtf-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="mtf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mtf-output">I={result.mountfordI.toFixed(5)} · approx={result.approxI.toFixed(5)}</div>{onCreateTable && <Button data-testid="mtf-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
