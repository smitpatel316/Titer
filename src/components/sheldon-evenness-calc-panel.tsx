import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSheldonEvenness, parseSheldonText } from "../stats/column/sheldon-evenness-calc";
export function SheldonEvennessCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 10 10 10");
  const result = useMemo(() => { const p = parseSheldonText(raw); return p.ok ? computeSheldonEvenness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Abundances</span><textarea data-testid="shl-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="shl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="shl-output">E={result.sheldonE.toFixed(4)} · N1={result.hillN1.toFixed(2)}</div>{onCreateTable && <Button data-testid="shl-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
