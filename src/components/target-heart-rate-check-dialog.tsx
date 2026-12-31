import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeThrTarget, computeThrIntensity, parseStrictFinite } from "../lib/target-heart-rate-check-calc";
type Tab = "thr-target" | "thr-intensity";
// Batch 220 hub calculator: every input carries a visible label.
export function TargetHeartRateCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("thr-target");
  const [ageYears, setAgeYears] = useState("40");
  const [intensityPercent, setIntensityPercent] = useState("70");
  const [targetHeartRateBpm, setTargetHeartRateBpm] = useState("126");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(ageYears); const v1 = parseStrictFinite(intensityPercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeThrTarget({ ageYears: v0, intensityPercent: v1 }); }, [ageYears, intensityPercent]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ageYears); const v1 = parseStrictFinite(targetHeartRateBpm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeThrIntensity({ ageYears: v0, targetHeartRateBpm: v1 }); }, [ageYears, targetHeartRateBpm]);
  const active = tab === "thr-target" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Target Heart Rate"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "thr-target", "Target Rate"], ["thr-intensity", "Intensity"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`thr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "thr-target" && <><label className="flex flex-col gap-1 text-xs text-secondary">Age (years)<input data-testid="thr-ageYears" aria-label="Age (years)" value={ageYears} onChange={(e) => setAgeYears(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Intensity (% of max)<input data-testid="thr-intensityPercent" aria-label="Intensity (% of max)" value={intensityPercent} onChange={(e) => setIntensityPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "thr-intensity" && <><label className="flex flex-col gap-1 text-xs text-secondary">Age (years)<input data-testid="thr-ageYears" aria-label="Age (years)" value={ageYears} onChange={(e) => setAgeYears(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Target heart rate (bpm)<input data-testid="thr-targetHeartRateBpm" aria-label="Target heart rate (bpm)" value={targetHeartRateBpm} onChange={(e) => setTargetHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="thr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="thr-output">{tab === "thr-target" && r0.ok && `Target heart rate (bpm)=${Number(r0.targetHeartRateBpm.toPrecision(6))}`} {tab === "thr-intensity" && r1.ok && `Intensity (% of max)=${Number(r1.intensityPercent.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="thr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
