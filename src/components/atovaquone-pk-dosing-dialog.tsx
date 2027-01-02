import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAtqDdiGate, computeAtqIndDose, computeAtqMealGate, parseStrictFinite } from "../lib/atovaquone-pk-dosing-calc";
type Tab = "atq-ind-dose" | "atq-meal-gate" | "atq-ddi-gate";
export function AtovaquonePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("atq-ind-dose");
  const [ind, setInd] = useState("pcp_tx"); const [meal, setMeal] = useState("high_fat"); const [alt, setAlt] = useState("1.2"); const [coMed, setCoMed] = useState("none");
  const dRes = useMemo(() => computeAtqIndDose({ indication: ind }), [ind]);
  const mRes = useMemo(() => computeAtqMealGate({ meal }), [meal]);
  const gRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT/ULN must be finite." } : computeAtqDdiGate({ coMed, altUln: v }); }, [alt, coMed]);
  const active = tab === "atq-ind-dose" ? dRes : tab === "atq-meal-gate" ? mRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="Atovaquone PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["atq-ind-dose", "Indication"], ["atq-meal-gate", "Meal Check"], ["atq-ddi-gate", "DDI / LFT"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`atq-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "atq-ind-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" data-testid="atq-ind" value={ind} onChange={(e) => setInd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="pcp_tx">Mild-Moderate PCP Treatment</option><option value="pcp_ppx">PCP Prophylaxis</option><option value="babesiosis">Babesiosis (+ Azithromycin)</option></select></label>}
    {tab === "atq-meal-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Meal state</span><select aria-label="Meal state" data-testid="atq-meal" value={meal} onChange={(e) => setMeal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="high_fat">With High-Fat Meal</option><option value="fasted">Fasted</option></select></label>}
    {tab === "atq-ddi-gate" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>ALT (x ULN)</span><input aria-label="ALT multiple of upper limit of normal" data-testid="atq-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Co-medication</span><select aria-label="Co-medication" data-testid="atq-comed" value={coMed} onChange={(e) => setCoMed(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="none">None</option><option value="rifampin">Rifampin</option><option value="tetracycline">Tetracycline</option></select></label></div>)}
    {!active.ok ? <div role="alert" data-testid="atq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="atq-output">{tab === "atq-ind-dose" && dRes.ok && `Daily=${String(dRes.dailyMg)}mg · ${dRes.schedule}`}{tab === "atq-meal-gate" && mRes.ok && `AUC=${mRes.relBioavail.toFixed(1)}x · ${mRes.guidance}`}{tab === "atq-ddi-gate" && gRes.ok && `ALT=${gRes.altUln.toFixed(1)} · ${gRes.status}`}</div>{onCreateTable && <Button data-testid="atq-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
