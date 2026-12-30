import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMagurranQ, parseMagurranQText } from "../stats/column/magurran-alpha-div";
export function MagurranAlphaDivPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("2 5 10 20 40 80");
  const result = useMemo(() => { const p = parseMagurranQText(raw); return p.ok ? computeMagurranQ(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Species Abundances (&gt;=4 values)</span><textarea data-testid="maq-input" rows={2} value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="maq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="maq-output">Q={result.qStat.toFixed(4)} · S={result.nSpecies}</div>{onCreateTable && <Button data-testid="maq-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
