import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFipPerKg, computeFipTotal, parseStrictFinite } from "../lib/fluid-intake-per-kg-check-calc";
type Tab = "fip-per-kg" | "fip-total";
// Batch 227 hub calculator: every input carries a visible label.
export function FluidIntakePerKgCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("fip-per-kg");
  const [totalFluidMl, setTotalFluidMl] = useState("2100");
  const [bodyWeightKg, setBodyWeightKg] = useState("70");
  const [fluidPerKgMl, setFluidPerKgMl] = useState("30");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalFluidMl); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFipPerKg({ totalFluidMl: v0, bodyWeightKg: v1 }); }, [totalFluidMl, bodyWeightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(fluidPerKgMl); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFipTotal({ fluidPerKgMl: v0, bodyWeightKg: v1 }); }, [fluidPerKgMl, bodyWeightKg]);
  const active = tab === "fip-per-kg" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Fluid Intake per kg"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["fip-per-kg", "Fluid intake (mL/kg)"], ["fip-total", "Total fluid intake (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`fip-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "fip-per-kg" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total fluid intake (mL)<input data-testid="fip-totalFluidMl" aria-label="Total fluid intake (mL)" value={totalFluidMl} onChange={(e) => setTotalFluidMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="fip-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "fip-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Fluid intake (mL/kg)<input data-testid="fip-fluidPerKgMl" aria-label="Fluid intake (mL/kg)" value={fluidPerKgMl} onChange={(e) => setFluidPerKgMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="fip-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="fip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fip-output">{tab === "fip-per-kg" && r0.ok && `Fluid intake (mL/kg)=${String(Number(r0.fluidPerKgMl.toPrecision(6)))}`} {tab === "fip-total" && r1.ok && `Total fluid intake (mL)=${String(Number(r1.totalFluidMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="fip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
