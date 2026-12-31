import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeUorRate, computeUorVolume, parseStrictFinite } from "../lib/urine-output-rate-check-calc";
type Tab = "uor-rate" | "uor-volume";
// Batch 221 hub calculator: every input carries a visible label.
export function UrineOutputRateCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("uor-rate");
  const [urineVolumeMl, setUrineVolumeMl] = useState("720");
  const [weightKg, setWeightKg] = useState("60");
  const [hours, setHours] = useState("12");
  const [rateMlKgH, setRateMlKgH] = useState("1");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(urineVolumeMl); const v1 = parseStrictFinite(weightKg); const v2 = parseStrictFinite(hours); return v0 === null || v1 === null || v2 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeUorRate({ urineVolumeMl: v0, weightKg: v1, hours: v2 }); }, [urineVolumeMl, weightKg, hours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(rateMlKgH); const v1 = parseStrictFinite(weightKg); const v2 = parseStrictFinite(hours); return v0 === null || v1 === null || v2 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeUorVolume({ rateMlKgH: v0, weightKg: v1, hours: v2 }); }, [rateMlKgH, weightKg, hours]);
  const active = tab === "uor-rate" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Urine Output Rate"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["uor-rate", "Rate"], ["uor-volume", "Volume"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`uor-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "uor-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Urine volume (mL)<input data-testid="uor-urineVolumeMl" aria-label="Urine volume (mL)" value={urineVolumeMl} onChange={(e) => setUrineVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Weight (kg)<input data-testid="uor-weightKg" aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Collection time (h)<input data-testid="uor-hours" aria-label="Collection time (h)" value={hours} onChange={(e) => setHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "uor-volume" && <><label className="flex flex-col gap-1 text-xs text-secondary">Urine output (mL/kg/h)<input data-testid="uor-rateMlKgH" aria-label="Urine output (mL/kg/h)" value={rateMlKgH} onChange={(e) => setRateMlKgH(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Weight (kg)<input data-testid="uor-weightKg" aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Collection time (h)<input data-testid="uor-hours" aria-label="Collection time (h)" value={hours} onChange={(e) => setHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="uor-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="uor-output">{tab === "uor-rate" && r0.ok && `Urine output (mL/kg/h)=${r0.rateMlKgH.toFixed(3)}`} {tab === "uor-volume" && r1.ok && `Urine volume (mL)=${r1.urineVolumeMl.toFixed(1)}`} </div>{onCreateTable && <Button data-testid="uor-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
