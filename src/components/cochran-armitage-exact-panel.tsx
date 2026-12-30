import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCochranArmitageExact, parseCochranArmitageText } from "../stats/column/cochran-armitage-exact";
export function CochranArmitageExactPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("0 5 45\n1 12 38\n2 22 28\n3 30 20");
  const result = useMemo(() => { const p = parseCochranArmitageText(raw); return p.ok ? computeCochranArmitageExact(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Ordered Rows (score cases controls)</span><textarea data-testid="ca-input" rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="ca-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ca-output">Z={result.zStat.toFixed(2)} · p={result.pValue.toExponential(2)}</div>{onCreateTable && <Button data-testid="ca-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
