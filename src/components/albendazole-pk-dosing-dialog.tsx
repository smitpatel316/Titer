import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAlbLabGate, computeAlbMealQc, computeAlbWtDose, parseStrictFinite } from "../lib/albendazole-pk-dosing-calc";
type Tab = "alb-wt-dose" | "alb-meal-qc" | "alb-lab-gate";
export function AlbendazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("alb-wt-dose");
  const [wt, setWt] = useState("65"); const [fat, setFat] = useState("45"); const [alt, setAlt] = useState("1.2"); const [anc, setAnc] = useState("2.8");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeAlbWtDose({ weightKg: v }); }, [wt]);
  const mRes = useMemo(() => { const v = parseStrictFinite(fat); return v === null ? { ok: false as const, error: "Meal fat must be finite." } : computeAlbMealQc({ mealFatG: v }); }, [fat]);
  const lRes = useMemo(() => {
    const a = parseStrictFinite(alt); const n = parseStrictFinite(anc);
    if (a === null || n === null) return { ok: false as const, error: "ALT ratio and ANC must be finite." };
    return computeAlbLabGate({ altUlnRatio: a, ancKUl: n });
  }, [alt, anc]);
  const active = tab === "alb-wt-dose" ? wRes : tab === "alb-meal-qc" ? mRes : lRes;
  return (<Dialog open={open} onClose={onClose} title="Albendazole PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["alb-wt-dose", "Weight Dose"], ["alb-meal-qc", "Fatty Meal"], ["alb-lab-gate", "LFT / CBC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`alb-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "alb-wt-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight in kg" data-testid="alb-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "alb-meal-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Co-administered meal fat (g)</span><input aria-label="Meal fat grams" data-testid="alb-fat" value={fat} onChange={(e) => setFat(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "alb-lab-gate" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>ALT (x ULN)</span><input aria-label="ALT multiple of ULN" data-testid="alb-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>ANC (K/µL)</span><input aria-label="Absolute neutrophil count K per uL" data-testid="alb-anc" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {!active.ok ? <div role="alert" data-testid="alb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="alb-output">{tab === "alb-wt-dose" && wRes.ok && `BID=${wRes.bidMg.toFixed(0)}mg (${wRes.dailyMg.toFixed(0)}mg/day)`}{tab === "alb-meal-qc" && mRes.ok && `Fat=${mRes.mealFatG.toFixed(1)}g · ${mRes.status}`}{tab === "alb-lab-gate" && lRes.ok && `ALT=${lRes.altUlnRatio.toFixed(2)}x · ANC=${lRes.ancKUl.toFixed(2)} · ${lRes.status}`}</div>{onCreateTable && <Button data-testid="alb-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
