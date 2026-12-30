import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRusselRao, parseRusselRaoText } from "../stats/column/russel-rao-sim";
export function RusselRaoSimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 2 2 6");
  const result = useMemo(() => { const p = parseRusselRaoText(raw); return p.ok ? computeRusselRao(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Binary 2x2 Counts: a b c d</span><input data-testid="rrs-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rrs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rrs-output">RR={result.rrSim.toFixed(4)} · d={result.rrDist.toFixed(4)}</div>{onCreateTable && <Button data-testid="rrs-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
