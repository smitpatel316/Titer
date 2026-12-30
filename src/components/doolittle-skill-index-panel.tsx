import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDoolittleSkill, parseDoolittleSkillText } from "../stats/column/doolittle-skill-index";
export function DoolittleSkillIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2 18");
  const result = useMemo(() => { const p = parseDoolittleSkillText(raw); return p.ok ? computeDoolittleSkill(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a(TP) b(FP) c(FN) d(TN)</span><input data-testid="dsi-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="dsi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dsi-output">CSS={result.css.toFixed(4)} · PPV={result.ppv.toFixed(3)} · FOR={result.forRate.toFixed(3)}</div>{onCreateTable && <Button data-testid="dsi-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
