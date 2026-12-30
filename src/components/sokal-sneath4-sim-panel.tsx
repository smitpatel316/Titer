import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSokalSneath4, parseSokalSneath4Text } from "../stats/column/sokal-sneath4-sim";
export function SokalSneath4SimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("9 1 1 9");
  const result = useMemo(() => { const p = parseSokalSneath4Text(raw); return p.ok ? computeSokalSneath4(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input data-testid="ss4-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ss4-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ss4-output">SS4={result.ss4Sim.toFixed(4)} · d={result.ss4Dist.toFixed(4)}</div>{onCreateTable && <Button data-testid="ss4-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
