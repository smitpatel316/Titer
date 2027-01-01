import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWipPerKg, computeWipTotal, parseStrictFinite } from "../lib/water-intake-per-kg-check-calc";
type Tab = "wip-per-kg" | "wip-total";
// Batch 224 hub calculator: every input carries a visible label.
export function WaterIntakePerKgCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("wip-per-kg");
  const [totalWaterMl, setTotalWaterMl] = useState("2100");
  const [bodyWeightKg, setBodyWeightKg] = useState("70");
  const [waterMlPerKg, setWaterMlPerKg] = useState("30");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalWaterMl); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWipPerKg({ totalWaterMl: v0, bodyWeightKg: v1 }); }, [totalWaterMl, bodyWeightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(waterMlPerKg); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWipTotal({ waterMlPerKg: v0, bodyWeightKg: v1 }); }, [waterMlPerKg, bodyWeightKg]);
  const active = tab === "wip-per-kg" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Water Intake per kg"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["wip-per-kg", "Water intake (mL/kg)"], ["wip-total", "Total water (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`wip-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "wip-per-kg" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total water (mL)<input data-testid="wip-totalWaterMl" aria-label="Total water (mL)" value={totalWaterMl} onChange={(e) => setTotalWaterMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="wip-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "wip-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Water intake (mL/kg)<input data-testid="wip-waterMlPerKg" aria-label="Water intake (mL/kg)" value={waterMlPerKg} onChange={(e) => setWaterMlPerKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="wip-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="wip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wip-output">{tab === "wip-per-kg" && r0.ok && `Water intake (mL/kg)=${String(Number(r0.waterMlPerKg.toPrecision(6)))}`} {tab === "wip-total" && r1.ok && `Total water (mL)=${String(Number(r1.totalWaterMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="wip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
