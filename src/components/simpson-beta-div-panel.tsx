import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSimpsonBeta, parseSimpsonBetaText } from "../stats/column/simpson-beta-div";
export function SimpsonBetaDivPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("8 2 6");
  const result = useMemo(() => { const p = parseSimpsonBetaText(raw); return p.ok ? computeSimpsonBeta(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a (shared), b (unique A), c (unique B)</span><input data-testid="sbd-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="sbd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sbd-output">βsim={result.betaSim.toFixed(4)} · βsne={result.betaSne.toFixed(4)} · βsor={result.betaSor.toFixed(4)}</div>{onCreateTable && <Button data-testid="sbd-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
