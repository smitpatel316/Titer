import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWbiRate, computeWbiDoseRate, parseStrictFinite } from "../lib/weight-based-infusion-rate-check-calc";
type Tab = "wbi-rate" | "wbi-dose-rate";
// Batch 225 hub calculator: every input carries a visible label.
export function WeightBasedInfusionRateCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("wbi-rate");
  const [doseRateMcgPerKgMin, setDoseRateMcgPerKgMin] = useState("5");
  const [bodyWeightKg, setBodyWeightKg] = useState("70");
  const [infusionRateMgPerHour, setInfusionRateMgPerHour] = useState("21");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(doseRateMcgPerKgMin); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWbiRate({ doseRateMcgPerKgMin: v0, bodyWeightKg: v1 }); }, [doseRateMcgPerKgMin, bodyWeightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(infusionRateMgPerHour); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWbiDoseRate({ infusionRateMgPerHour: v0, bodyWeightKg: v1 }); }, [infusionRateMgPerHour, bodyWeightKg]);
  const active = tab === "wbi-rate" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Weight-Based Infusion Rate"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["wbi-rate", "Infusion rate (mg/hour)"], ["wbi-dose-rate", "Dose rate (mcg/kg/min)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`wbi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "wbi-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose rate (mcg/kg/min)<input data-testid="wbi-doseRateMcgPerKgMin" aria-label="Dose rate (mcg/kg/min)" value={doseRateMcgPerKgMin} onChange={(e) => setDoseRateMcgPerKgMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="wbi-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "wbi-dose-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Infusion rate (mg/hour)<input data-testid="wbi-infusionRateMgPerHour" aria-label="Infusion rate (mg/hour)" value={infusionRateMgPerHour} onChange={(e) => setInfusionRateMgPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="wbi-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="wbi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wbi-output">{tab === "wbi-rate" && r0.ok && `Infusion rate (mg/hour)=${String(Number(r0.infusionRateMgPerHour.toPrecision(6)))}`} {tab === "wbi-dose-rate" && r1.ok && `Dose rate (mcg/kg/min)=${String(Number(r1.doseRateMcgPerKgMin.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="wbi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
