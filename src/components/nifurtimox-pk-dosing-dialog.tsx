import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNfxContraGate, computeNfxNeuroGate, computeNfxWtDose, parseStrictFinite } from "../lib/nifurtimox-pk-dosing-calc";
type Tab = "nfx-wt-dose" | "nfx-neuro-gate" | "nfx-contra-gate";
export function NifurtimoxPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("nfx-wt-dose");
  const [wt, setWt] = useState("50"); const [sym, setSym] = useState("none"); const [rf, setRf] = useState("none");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeNfxWtDose({ weightKg: v }); }, [wt]);
  const nRes = useMemo(() => computeNfxNeuroGate({ neuroSymptom: sym }), [sym]);
  const cRes = useMemo(() => computeNfxContraGate({ riskFactor: rf }), [rf]);
  const active = tab === "nfx-wt-dose" ? wRes : tab === "nfx-neuro-gate" ? nRes : cRes;
  return (<Dialog open={open} onClose={onClose} title="Nifurtimox PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["nfx-wt-dose", "Weight Dose"], ["nfx-neuro-gate", "CNS / Neuro"], ["nfx-contra-gate", "Contraindications"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`nfx-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "nfx-wt-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg, &gt;= 2.5)</span><input aria-label="Weight in kg" data-testid="nfx-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "nfx-neuro-gate" && <label className="flex flex-col gap-1 text-secondary"><span>CNS / neuropathy symptom</span><select aria-label="CNS or neuropathy symptom" data-testid="nfx-sym" value={sym} onChange={(e) => setSym(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="mild_headache">Mild headache / anorexia</option><option value="seizure_psychosis_neuropathy">Seizure / Psychosis / Neuropathy</option></select></label>}
    {tab === "nfx-contra-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Alcohol / porphyria factor</span><select aria-label="Alcohol or porphyria risk factor" data-testid="nfx-rf" value={rf} onChange={(e) => setRf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="alcohol">Concurrent alcohol use</option><option value="porphyria">Acute porphyria history</option></select></label>}
    {!active.ok ? <div role="alert" data-testid="nfx-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nfx-output">{tab === "nfx-wt-dose" && wRes.ok && `Daily=${wRes.dailyMinMg.toFixed(0)}-${wRes.dailyMaxMg.toFixed(0)}mg/day`}{tab === "nfx-neuro-gate" && nRes.ok && `Neuro=${nRes.neuroSymptom} · ${nRes.status}`}{tab === "nfx-contra-gate" && cRes.ok && `Risk=${cRes.riskFactor} · ${cRes.status}`}</div>{onCreateTable && <Button data-testid="nfx-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
