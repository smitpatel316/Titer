import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNtzAgeDose, computeNtzDdiGate, computeNtzFoodQc, parseStrictFinite } from "../lib/nitazoxanide-pk-dosing-calc";
type Tab = "ntz-age-dose" | "ntz-food-qc" | "ntz-ddi-gate";
export function NitazoxanidePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ntz-age-dose");
  const [age, setAge] = useState("30"); const [food, setFood] = useState("yes"); const [ddi, setDdi] = useState("none");
  const aRes = useMemo(() => { const v = parseStrictFinite(age); return v === null ? { ok: false as const, error: "Age must be finite." } : computeNtzAgeDose({ ageYears: v }); }, [age]);
  const fRes = useMemo(() => computeNtzFoodQc({ withFood: food }), [food]);
  const dRes = useMemo(() => computeNtzDdiGate({ highProteinDrug: ddi }), [ddi]);
  const active = tab === "ntz-age-dose" ? aRes : tab === "ntz-food-qc" ? fRes : dRes;
  return (<Dialog open={open} onClose={onClose} title="Nitazoxanide PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ntz-age-dose", "Age Dose"], ["ntz-food-qc", "Food Check"], ["ntz-ddi-gate", "Protein DDI"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ntz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ntz-age-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Age (years, &gt;= 1; fractional ages floored to completed years)</span><input aria-label="Patient age in years" data-testid="ntz-age" value={age} onChange={(e) => setAge(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "ntz-food-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Administered with food</span><select aria-label="Administered with food" data-testid="ntz-food" value={food} onChange={(e) => setFood(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes (with meal)</option><option value="no">No (fasting)</option></select></label>}
    {tab === "ntz-ddi-gate" && <label className="flex flex-col gap-1 text-secondary"><span>High-protein-bound co-medication</span><select aria-label="High protein bound co-medication" data-testid="ntz-ddi" value={ddi} onChange={(e) => setDdi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="warfarin">Warfarin</option><option value="narrow_ti_other">Other narrow-TI drug</option></select></label>}
    {!active.ok ? <div role="alert" data-testid="ntz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ntz-output">{tab === "ntz-age-dose" && aRes.ok && `Dose=${String(aRes.doseMgQ12h)}mg q12h · ${aRes.formulation}`}{tab === "ntz-food-qc" && fRes.ok && `Food=${fRes.withFood} · ${fRes.status}`}{tab === "ntz-ddi-gate" && dRes.ok && `DDI=${dRes.highProteinDrug} · ${dRes.status}`}</div>{onCreateTable && <Button data-testid="ntz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
