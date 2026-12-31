import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBmiCalc, computeBmiHealthyRange, parseStrictFinite } from "../lib/bmi-adult-class-check-calc";
type Tab = "bmi-calc" | "bmi-healthy-range";
// Batch 218 hub calculator: every input carries a visible label.
export function BmiAdultClassCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bmi-calc");
  const [weightKg, setWeightkg] = useState("70"); const [heightCm, setHeightcm] = useState("175");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(weightKg); const v1 = parseStrictFinite(heightCm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBmiCalc({ weightKg: v0, heightCm: v1 }); }, [weightKg, heightCm]); const r1 = useMemo(() => { const v0 = parseStrictFinite(heightCm); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBmiHealthyRange({ heightCm: v0 }); }, [heightCm]);
  const active = tab === "bmi-calc" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Adult BMI & Healthy Weight Range"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bmi-calc", "BMI"], ["bmi-healthy-range", "Healthy Range"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bmi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bmi-calc" && <><label className="flex flex-col gap-1 text-xs text-secondary">Weight (kg)<input data-testid="bmi-weightKg" aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightkg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Height (cm)<input data-testid="bmi-heightCm" aria-label="Height (cm)" value={heightCm} onChange={(e) => setHeightcm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>} {tab === "bmi-healthy-range" && <><label className="flex flex-col gap-1 text-xs text-secondary">Height (cm)<input data-testid="bmi-heightCm" aria-label="Height (cm)" value={heightCm} onChange={(e) => setHeightcm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="bmi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bmi-output">{tab === "bmi-calc" && r0.ok && `BMI=${r0.bmi.toFixed(1)} · ${r0.classification}`} {tab === "bmi-healthy-range" && r1.ok && `Healthy=${r1.minKg.toFixed(1)}-${r1.maxKg.toFixed(1)}kg`} </div>{onCreateTable && <Button data-testid="bmi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
