import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHarrisonBeta, parseHarrisonText } from "../stats/column/harrison-beta-turn";
export function HarrisonBetaTurnPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("24 10 12 14");
  const result = useMemo(() => { const p = parseHarrisonText(raw); return p.ok ? computeHarrisonBeta(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Gamma followed by site alphas</span><textarea data-testid="har-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="har-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="har-output">betaH={result.betaH.toFixed(4)} · bm1={result.betaMinus1.toFixed(4)}</div>{onCreateTable && <Button data-testid="har-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
