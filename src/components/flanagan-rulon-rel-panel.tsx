import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFlanaganRulon, parseFlanaganRulonText } from "../stats/column/flanagan-rulon-rel";
export function FlanaganRulonRelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("4 25");
  const result = useMemo(() => { const p = parseFlanaganRulonText(raw); return p.ok ? computeFlanaganRulon(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Half-difference variance Var(D), Total variance Var(T)</span><input aria-label="Half difference variance and total variance" data-testid="frr-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="frr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="frr-output">r_tt={result.reliability.toFixed(4)} · SEM={result.errorSd.toFixed(4)}</div>{onCreateTable && <Button data-testid="frr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
