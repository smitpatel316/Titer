import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHeipEvenness, parseHeipText } from "../stats/column/heip-evenness-calc";
export function HeipEvennessCalcPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("25 25 25 25");
  const result = useMemo(() => { const p = parseHeipText(raw); return p.ok ? computeHeipEvenness(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Taxon Weights (&gt;=2 positive bins)</span><textarea data-testid="heip-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="heip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="heip-output">Heip={result.heip.toFixed(4)} · BG={result.buzasGibson.toFixed(4)}</div>{onCreateTable && <Button data-testid="heip-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
