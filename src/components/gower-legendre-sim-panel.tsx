import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGowerLegendre, parseGowerLegendreText } from "../stats/column/gower-legendre-sim";
export function GowerLegendreSimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2 18");
  const [theta, setTheta] = useState("1.5");
  const result = useMemo(() => {
    const p = parseGowerLegendreText(raw);
    if (!p.ok) return p;
    const tNum = theta.trim() === "" ? Number.NaN : Number(theta);
    return computeGowerLegendre({ ...p, theta: tNum });
  }, [raw, theta]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input aria-label="2x2 counts a b c d" data-testid="gls-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Mismatch weight (theta &gt; 0)</span><input aria-label="Mismatch weight theta" data-testid="gls-theta" value={theta} onChange={(e) => setTheta(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="gls-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gls-output">S={result.gowerLegendre.toFixed(4)} · theta={result.theta.toFixed(2)}</div>{onCreateTable && <Button data-testid="gls-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
