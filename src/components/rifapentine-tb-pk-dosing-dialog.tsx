import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRpnLftGate, computeRpnMealCheck, computeRpnRegimen, parseStrictFinite } from "../lib/rifapentine-tb-pk-dosing-calc";
type Tab = "rpn-regimen" | "rpn-meal-check" | "rpn-lft-gate";
export function RifapentineTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rpn-regimen");
  const [reg, setReg] = useState("3hp"); const [meal, setMeal] = useState("high_fat"); const [alt, setAlt] = useState("1.2");
  const dRes = useMemo(() => computeRpnRegimen({ regimen: reg }), [reg]);
  const mRes = useMemo(() => computeRpnMealCheck({ meal }), [meal]);
  const lRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT/ULN must be finite." } : computeRpnLftGate({ altUln: v }); }, [alt]);
  const active = tab === "rpn-regimen" ? dRes : tab === "rpn-meal-check" ? mRes : lRes;
  return (<Dialog open={open} onClose={onClose} title="Rifapentine TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rpn-regimen", "Regimen"], ["rpn-meal-check", "Meal Check"], ["rpn-lft-gate", "LFT Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rpn-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rpn-regimen" && <select data-testid="rpn-reg" value={reg} onChange={(e) => setReg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="3hp">3HP Weekly (900 mg)</option><option value="daily_1200">HPMZ Daily (1200 mg)</option></select>}
    {tab === "rpn-meal-check" && <select data-testid="rpn-meal" value={meal} onChange={(e) => setMeal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="high_fat">High-Fat Meal</option><option value="low_fat">Low-Fat Meal</option><option value="fasted">Fasted</option></select>}
    {tab === "rpn-lft-gate" && <input data-testid="rpn-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="rpn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rpn-output">{tab === "rpn-regimen" && dRes.ok && `Dose=${dRes.doseMg}mg · ${dRes.schedule}`}{tab === "rpn-meal-check" && mRes.ok && `AUC=${mRes.relBioavail.toFixed(2)}x · ${mRes.guidance}`}{tab === "rpn-lft-gate" && lRes.ok && `ALT=${lRes.altUln.toFixed(1)} · ${lRes.status}`}</div>{onCreateTable && <Button data-testid="rpn-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
