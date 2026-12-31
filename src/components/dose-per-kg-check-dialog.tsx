import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDpkTotal, computeDpkPerKg, parseStrictFinite } from "../lib/dose-per-kg-check-calc";
type Tab = "dpk-total" | "dpk-perkg";
// Batch 220 hub calculator: every input carries a visible label.
export function DosePerKgCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dpk-total");
  const [doseMgPerKg, setDoseMgPerKg] = useState("15");
  const [weightKg, setWeightKg] = useState("70");
  const [totalDoseMg, setTotalDoseMg] = useState("1050");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(doseMgPerKg); const v1 = parseStrictFinite(weightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDpkTotal({ doseMgPerKg: v0, weightKg: v1 }); }, [doseMgPerKg, weightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalDoseMg); const v1 = parseStrictFinite(weightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDpkPerKg({ totalDoseMg: v0, weightKg: v1 }); }, [totalDoseMg, weightKg]);
  const active = tab === "dpk-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Weight-Based Dose (mg/kg)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "dpk-total", "Total Dose"], ["dpk-perkg", "mg/kg"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dpk-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dpk-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose (mg/kg)<input data-testid="dpk-doseMgPerKg" aria-label="Dose (mg/kg)" value={doseMgPerKg} onChange={(e) => setDoseMgPerKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Weight (kg)<input data-testid="dpk-weightKg" aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dpk-perkg" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total dose (mg)<input data-testid="dpk-totalDoseMg" aria-label="Total dose (mg)" value={totalDoseMg} onChange={(e) => setTotalDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Weight (kg)<input data-testid="dpk-weightKg" aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dpk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dpk-output">{tab === "dpk-total" && r0.ok && `Total dose (mg)=${Number(r0.totalDoseMg.toPrecision(6))}`} {tab === "dpk-perkg" && r1.ok && `Dose (mg/kg)=${Number(r1.doseMgPerKg.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="dpk-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
