import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClindaDose, computeClindaInfusionRate, computeClindaIvConc, parseStrictFinite } from "../lib/clindamycin-pk-dosing-calc";
type Tab = "clinda-dose" | "clinda-iv-conc" | "clinda-infusion-rate";
const inputCls = "rounded border border-separator bg-control px-2 py-1 font-mono text-primary";
export function ClindamycinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("clinda-dose");
  const [ind, setInd] = useState<"adult" | "peds">("adult"); const [wt, setWt] = useState("70"); const [vol, setVol] = useState("50"); const [min, setMin] = useState("30");
  // Sweep198 M4: conc/rate dose was silently fixed at 600 mg — expose it
  // as a real input shared by both tabs (default still 600).
  const [ivDose, setIvDose] = useState("600");
  // Sweep198 M2: adult fixed dose ignores weight entirely (input hidden
  // in adult mode, mirroring doxycycline); stale weight cannot block it.
  const dRes = useMemo(() => { if (ind === "adult") return computeClindaDose({ indication: ind }); const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeClindaDose({ weightKg: v, indication: ind }); }, [wt, ind]);
  const cRes = useMemo(() => { const d = parseStrictFinite(ivDose); const v = parseStrictFinite(vol); return d === null ? { ok: false as const, error: "Dose must be finite." } : v === null ? { ok: false as const, error: "Volume must be finite." } : computeClindaIvConc({ doseMg: d, volumeMl: v }); }, [ivDose, vol]);
  const rRes = useMemo(() => { const d = parseStrictFinite(ivDose); const v = parseStrictFinite(min); return d === null ? { ok: false as const, error: "Dose must be finite." } : v === null ? { ok: false as const, error: "Duration must be finite." } : computeClindaInfusionRate({ doseMg: d, durationMin: v }); }, [ivDose, min]);
  const active = tab === "clinda-dose" ? dRes : tab === "clinda-iv-conc" ? cRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="Clindamycin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["clinda-dose", "Dose"], ["clinda-iv-conc", "IV Conc"], ["clinda-infusion-rate", "Rate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`clinda-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "clinda-dose" && <select aria-label="Age group" data-testid="clinda-ind" value={ind} onChange={(e) => setInd(e.target.value as "adult" | "peds")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult (600 mg IV q8h)</option><option value="peds">Peds (30 mg/kg/day div q8h)</option></select>}
    {tab === "clinda-dose" && ind === "peds" && <input aria-label="Weight (kg)" data-testid="clinda-wt" value={wt} onChange={(e) => setWt(e.target.value)} className={inputCls} />}
    {tab === "clinda-dose" && ind === "peds" && <div data-testid="clinda-note" className="text-secondary">Weight-based only: no age floor/band applied — verify age eligibility against current labeling.</div>}
    {tab !== "clinda-dose" && <input aria-label="Dose (mg)" data-testid="clinda-iv-dose" value={ivDose} onChange={(e) => setIvDose(e.target.value)} className={inputCls} />}
    {tab === "clinda-iv-conc" && <input aria-label="Volume (mL)" data-testid="clinda-vol" value={vol} onChange={(e) => setVol(e.target.value)} className={inputCls} />}
    {tab === "clinda-infusion-rate" && <input aria-label="Duration (min)" data-testid="clinda-min" value={min} onChange={(e) => setMin(e.target.value)} className={inputCls} />}
    {!active.ok ? <div role="alert" data-testid="clinda-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="clinda-output">{tab === "clinda-dose" && dRes.ok && `Daily=${dRes.dailyMg.toFixed(0)} mg${dRes.capped ? " (capped at 2700 mg/d)" : ""}`}{tab === "clinda-iv-conc" && cRes.ok && `Conc=${cRes.concMgMl.toFixed(1)} mg/mL (${cRes.withinCap ? "<=18 OK" : ">18 EXCEEDS cap"})`}{tab === "clinda-infusion-rate" && rRes.ok && `Rate=${rRes.rateMgMin.toFixed(1)} mg/min (${rRes.withinCap ? "<=30 OK" : ">30 EXCEEDS cap"})`}</div>{onCreateTable && <Button data-testid="clinda-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
