import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeJoreskogRho, parseJoreskogLoadingsText } from "../stats/column/joreskog-rho-rel";
export function JoreskogRhoRelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("0.8 0.8 0.8 0.8");
  const result = useMemo(() => { const p = parseJoreskogLoadingsText(raw); return p.ok ? computeJoreskogRho(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Standardized factor loadings (0 &lt; lambda &lt; 1)</span><input aria-label="Standardized factor loadings" data-testid="jrr-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="jrr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="jrr-output">rhoC={result.rhoC.toFixed(4)} · AVE={result.ave.toFixed(4)} · K={String(result.kIndicators)}</div>{onCreateTable && <Button data-testid="jrr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
