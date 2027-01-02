import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGilmerFeldt, parseGilmerMatrixText } from "../stats/column/gilmer-feldt-rel";
export function GilmerFeldtRelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("2 2 3; 2 6 6; 3 6 10");
  const result = useMemo(() => { const p = parseGilmerMatrixText(raw); return p.ok ? computeGilmerFeldt(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Symmetric KxK covariance matrix (rows separated by ;)</span><input aria-label="Symmetric K by K covariance matrix" data-testid="gfr-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="gfr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gfr-output">r_GF={result.gilmerFeldt.toFixed(4)} · K={String(result.kParts)} · VarT={result.varTotal === null ? "undefined (overflow)" : result.varTotal.toFixed(2)}</div>{onCreateTable && <Button data-testid="gfr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
