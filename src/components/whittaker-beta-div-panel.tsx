import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWhittakerBeta, parseWhittakerText } from "../stats/column/whittaker-beta-div";
export function WhittakerBetaDivPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("24 10 12 14");
  const result = useMemo(() => { const p = parseWhittakerText(raw); return p.ok ? computeWhittakerBeta(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Gamma followed by site alphas</span><textarea data-testid="whi-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="whi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="whi-output">betaW={result.betaW.toFixed(4)} · mean={result.meanAlpha.toFixed(2)}</div>{onCreateTable && <Button data-testid="whi-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
