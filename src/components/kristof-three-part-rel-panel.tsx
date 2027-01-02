import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKristofThreePart, parseKristofText } from "../stats/column/kristof-three-part-rel";
export function KristofThreePartRelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("4 4 4 45");
  const result = useMemo(() => { const p = parseKristofText(raw); return p.ok ? computeKristofThreePart(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Covariances c12 c13 c23 and Var(T)</span><input aria-label="Part covariances c12 c13 c23 and total variance" data-testid="ktp-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ktp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ktp-output">r_K={result.kristofRel.toFixed(4)}</div>{onCreateTable && <Button data-testid="ktp-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
