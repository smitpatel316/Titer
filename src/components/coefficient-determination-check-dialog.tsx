import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCodR2, computeCodR, parseStrictFinite } from "../lib/coefficient-determination-check-calc";
type Tab = "cod-r2" | "cod-r";
// Batch 221 hub calculator: every input carries a visible label.
export function CoefficientDeterminationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cod-r2");
  const [correlationR, setCorrelationR] = useState("0.8");
  const [rSquared, setRSquared] = useState("0.64");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(correlationR); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCodR2({ correlationR: v0 }); }, [correlationR]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(rSquared); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCodR({ rSquared: v0 }); }, [rSquared]);
  const active = tab === "cod-r2" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Coefficient of Determination (R2)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cod-r2", "R squared"], ["cod-r", "Correlation r"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cod-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cod-r2" && <><label className="flex flex-col gap-1 text-xs text-secondary">Correlation r<input data-testid="cod-correlationR" aria-label="Correlation r" value={correlationR} onChange={(e) => setCorrelationR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cod-r" && <><label className="flex flex-col gap-1 text-xs text-secondary">R squared<input data-testid="cod-rSquared" aria-label="R squared" value={rSquared} onChange={(e) => setRSquared(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cod-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cod-output">{tab === "cod-r2" && r0.ok && `R squared=${Number(r0.rSquared.toPrecision(6))}`} {tab === "cod-r" && r1.ok && `Correlation r (positive root)=${Number(r1.correlationR.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="cod-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
