import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBfmMass, computeBfmPercent, parseStrictFinite } from "../lib/body-fat-mass-check-calc";
type Tab = "bfm-mass" | "bfm-percent";
// Batch 226 hub calculator: every input carries a visible label.
export function BodyFatMassCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bfm-mass");
  const [bodyFatPercent, setBodyFatPercent] = useState("20");
  const [bodyWeightKg, setBodyWeightKg] = useState("70");
  const [bodyFatMassKg, setBodyFatMassKg] = useState("14");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(bodyFatPercent); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBfmMass({ bodyFatPercent: v0, bodyWeightKg: v1 }); }, [bodyFatPercent, bodyWeightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(bodyFatMassKg); const v1 = parseStrictFinite(bodyWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBfmPercent({ bodyFatMassKg: v0, bodyWeightKg: v1 }); }, [bodyFatMassKg, bodyWeightKg]);
  const active = tab === "bfm-mass" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Body Fat Mass"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bfm-mass", "Body fat mass (kg)"], ["bfm-percent", "Body fat (%)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bfm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bfm-mass" && <><label className="flex flex-col gap-1 text-xs text-secondary">Body fat (%)<input data-testid="bfm-bodyFatPercent" aria-label="Body fat (%)" value={bodyFatPercent} onChange={(e) => setBodyFatPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="bfm-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "bfm-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Body fat mass (kg)<input data-testid="bfm-bodyFatMassKg" aria-label="Body fat mass (kg)" value={bodyFatMassKg} onChange={(e) => setBodyFatMassKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Body weight (kg)<input data-testid="bfm-bodyWeightKg" aria-label="Body weight (kg)" value={bodyWeightKg} onChange={(e) => setBodyWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="bfm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bfm-output">{tab === "bfm-mass" && r0.ok && `Body fat mass (kg)=${String(Number(r0.bodyFatMassKg.toPrecision(6)))}`} {tab === "bfm-percent" && r1.ok && `Body fat (%)=${String(Number(r1.bodyFatPercent.toPrecision(15)))}`} </div>{onCreateTable && <Button data-testid="bfm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
