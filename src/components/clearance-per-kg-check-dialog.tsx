import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCpkPerKg, computeCpkTotal, parseStrictFinite } from "../lib/clearance-per-kg-check-calc";
type Tab = "cpk-per-kg" | "cpk-total";
// Batch 226 hub calculator: every input carries a visible label.
export function ClearancePerKgCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cpk-per-kg");
  const [totalClearanceMlPerMin, setTotalClearanceMlPerMin] = useState("420");
  const [bodyWeightKg, setBodyWeightKg] = useState("70");
  const [clearanceMlPerMinPerKg, setClearanceMlPerMinPerKg] = useState("6");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalClearanceMlPerMin); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCpkPerKg({ totalClearanceMlPerMin: v0, bodyWeightKg: v1 }); }, [totalClearanceMlPerMin, bodyWeightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(clearanceMlPerMinPerKg); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCpkTotal({ clearanceMlPerMinPerKg: v0, bodyWeightKg: v1 }); }, [clearanceMlPerMinPerKg, bodyWeightKg]);
  const active = tab === "cpk-per-kg" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Clearance per kg"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cpk-per-kg", "Clearance (mL/min/kg)"], ["cpk-total", "Total clearance (mL/min)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cpk-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cpk-per-kg" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total clearance (mL/min)<input data-testid="cpk-totalClearanceMlPerMin" aria-label="Total clearance (mL/min)" value={totalClearanceMlPerMin} onChange={(e) => setTotalClearanceMlPerMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="cpk-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cpk-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Clearance (mL/min/kg)<input data-testid="cpk-clearanceMlPerMinPerKg" aria-label="Clearance (mL/min/kg)" value={clearanceMlPerMinPerKg} onChange={(e) => setClearanceMlPerMinPerKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="cpk-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cpk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cpk-output">{tab === "cpk-per-kg" && r0.ok && `Clearance (mL/min/kg)=${(Number.isInteger(r0.clearanceMlPerMinPerKg) ? String(r0.clearanceMlPerMinPerKg) : String(Number(r0.clearanceMlPerMinPerKg.toPrecision(6))))}`} {tab === "cpk-total" && r1.ok && `Total clearance (mL/min)=${(Number.isInteger(r1.totalClearanceMlPerMin) ? String(r1.totalClearanceMlPerMin) : String(Number(r1.totalClearanceMlPerMin.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="cpk-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
