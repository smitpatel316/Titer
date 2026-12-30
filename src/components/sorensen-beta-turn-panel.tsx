import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSorensenBeta, parseSorensenBetaText } from "../stats/column/sorensen-beta-turn";
export function SorensenBetaTurnPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 4 2");
  const result = useMemo(() => { const p = parseSorensenBetaText(raw); return p.ok ? computeSorensenBeta(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a (shared), b (unique 1), c (unique 2)</span><input data-testid="sbt-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="sbt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sbt-output">SOR={result.betaSor.toFixed(4)} · SIM={result.betaSim.toFixed(4)} · SNE={result.betaSne.toFixed(4)}</div>{onCreateTable && <Button data-testid="sbt-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
