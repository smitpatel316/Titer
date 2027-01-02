import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRvcResidual, computeRvcObserved, parseStrictFinite } from "../lib/residual-value-check-calc";
type Tab = "rvc-residual" | "rvc-observed";
// Batch 226 hub calculator: every input carries a visible label.
export function ResidualValueCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rvc-residual");
  const [observedValue, setObservedValue] = useState("12");
  const [predictedValue, setPredictedValue] = useState("10");
  const [residualValue, setResidualValue] = useState("2");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(observedValue); const v1 = parseStrictFinite(predictedValue); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRvcResidual({ observedValue: v0, predictedValue: v1 }); }, [observedValue, predictedValue]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(predictedValue); const v1 = parseStrictFinite(residualValue); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRvcObserved({ predictedValue: v0, residualValue: v1 }); }, [predictedValue, residualValue]);
  const active = tab === "rvc-residual" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Residual Value"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rvc-residual", "Residual value"], ["rvc-observed", "Observed value"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rvc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rvc-residual" && <><label className="flex flex-col gap-1 text-xs text-secondary">Observed value<input data-testid="rvc-observedValue" aria-label="Observed value" value={observedValue} onChange={(e) => setObservedValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Predicted value<input data-testid="rvc-predictedValue" aria-label="Predicted value" value={predictedValue} onChange={(e) => setPredictedValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "rvc-observed" && <><label className="flex flex-col gap-1 text-xs text-secondary">Predicted value<input data-testid="rvc-predictedValue" aria-label="Predicted value" value={predictedValue} onChange={(e) => setPredictedValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Residual value<input data-testid="rvc-residualValue" aria-label="Residual value" value={residualValue} onChange={(e) => setResidualValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="rvc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rvc-output">{tab === "rvc-residual" && r0.ok && `Residual value=${(Number.isInteger(r0.residualValue) ? String(r0.residualValue) : String(Number(r0.residualValue.toPrecision(6))))}`} {tab === "rvc-observed" && r1.ok && `Observed value=${(Number.isInteger(r1.observedValue) ? String(r1.observedValue) : String(Number(r1.observedValue.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="rvc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
