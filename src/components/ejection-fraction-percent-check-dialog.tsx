import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEfpPercent, computeEfpStroke, parseStrictFinite } from "../lib/ejection-fraction-percent-check-calc";
type Tab = "efp-percent" | "efp-stroke";
// Batch 225 hub calculator: every input carries a visible label.
export function EjectionFractionPercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("efp-percent");
  const [strokeVolumeMl, setStrokeVolumeMl] = useState("60");
  const [endDiastolicVolumeMl, setEndDiastolicVolumeMl] = useState("120");
  const [ejectionFractionPercent, setEjectionFractionPercent] = useState("50");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(strokeVolumeMl); const v1 = parseStrictFinite(endDiastolicVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEfpPercent({ strokeVolumeMl: v0, endDiastolicVolumeMl: v1 }); }, [strokeVolumeMl, endDiastolicVolumeMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ejectionFractionPercent); const v1 = parseStrictFinite(endDiastolicVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEfpStroke({ ejectionFractionPercent: v0, endDiastolicVolumeMl: v1 }); }, [ejectionFractionPercent, endDiastolicVolumeMl]);
  const active = tab === "efp-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Ejection Fraction Percent"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["efp-percent", "Ejection fraction (%)"], ["efp-stroke", "Stroke volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`efp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "efp-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Stroke volume (mL)<input data-testid="efp-strokeVolumeMl" aria-label="Stroke volume (mL)" value={strokeVolumeMl} onChange={(e) => setStrokeVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">End-diastolic volume (mL)<input data-testid="efp-endDiastolicVolumeMl" aria-label="End-diastolic volume (mL)" value={endDiastolicVolumeMl} onChange={(e) => setEndDiastolicVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "efp-stroke" && <><label className="flex flex-col gap-1 text-xs text-secondary">Ejection fraction (%)<input data-testid="efp-ejectionFractionPercent" aria-label="Ejection fraction (%)" value={ejectionFractionPercent} onChange={(e) => setEjectionFractionPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">End-diastolic volume (mL)<input data-testid="efp-endDiastolicVolumeMl" aria-label="End-diastolic volume (mL)" value={endDiastolicVolumeMl} onChange={(e) => setEndDiastolicVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="efp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="efp-output">{tab === "efp-percent" && r0.ok && `Ejection fraction (%)=${String(Number(r0.ejectionFractionPercent.toPrecision(15)))}`} {tab === "efp-stroke" && r1.ok && `Stroke volume (mL)=${String(Number(r1.strokeVolumeMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="efp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
