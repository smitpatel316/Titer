import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDoxyFaucMic, computeDoxyIvConc, computeDoxyRegimen, parseStrictFinite } from "../lib/doxycycline-pk-dosing-calc";
type Tab = "doxy-regimen" | "doxy-iv-conc" | "doxy-fauc-mic";
const inputCls = "rounded border border-separator bg-control px-2 py-1 font-mono text-primary";
export function DoxycyclinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("doxy-regimen");
  const [ind, setInd] = useState<"adult" | "peds">("adult"); const [wt, setWt] = useState("20"); const [vol, setVol] = useState("250"); const [mic, setMic] = useState("0.25");
  // Sweep198 M4: IV-conc dose was silently 100 mg and fAUC daily/CL/fu
  // were silently 200/2.8/0.1 — expose all as real inputs.
  const [ivDose, setIvDose] = useState("100");
  const [cl, setCl] = useState("2.8"); const [fu, setFu] = useState("0.1");
  const [dailyOverride, setDailyOverride] = useState<string | null>(null);
  const rRes = useMemo(() => { if (ind === "adult") return computeDoxyRegimen({ indication: ind }); const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeDoxyRegimen({ indication: ind, weightKg: v }); }, [ind, wt]);
  // fAUC daily dose follows the Regimen tab (adult 200, peds weight-based)
  // until edited here; any regimen change re-syncs it, so it cannot go stale.
  const regimenDaily = rRes.ok ? rRes.dailyMg : null;
  useEffect(() => { setDailyOverride(null); }, [regimenDaily]);
  const daily = dailyOverride ?? (regimenDaily === null ? "200" : String(Math.round(regimenDaily * 10) / 10));
  const iRes = useMemo(() => { const d = parseStrictFinite(ivDose); const v = parseStrictFinite(vol); return d === null ? { ok: false as const, error: "Dose must be finite." } : v === null ? { ok: false as const, error: "Volume must be finite." } : computeDoxyIvConc({ doseMg: d, volumeMl: v }); }, [ivDose, vol]);
  const fRes = useMemo(() => { const d = parseStrictFinite(daily); const m = parseStrictFinite(mic); const c = parseStrictFinite(cl); const f = parseStrictFinite(fu); return d === null ? { ok: false as const, error: "Daily dose must be finite." } : m === null ? { ok: false as const, error: "MIC must be finite." } : c === null ? { ok: false as const, error: "Clearance must be finite." } : f === null ? { ok: false as const, error: "Free fraction must be finite." } : computeDoxyFaucMic({ dailyMg: d, micMgL: m, clearanceLh: c, fu: f }); }, [daily, mic, cl, fu]);
  const active = tab === "doxy-regimen" ? rRes : tab === "doxy-iv-conc" ? iRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Doxycycline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["doxy-regimen", "Regimen"], ["doxy-iv-conc", "IV Conc"], ["doxy-fauc-mic", "fAUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`doxy-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "doxy-regimen" && ind === "peds" && <input aria-label="Weight (kg)" data-testid="doxy-wt" value={wt} onChange={(e) => setWt(e.target.value)} className={inputCls} />}
    {tab === "doxy-regimen" && <select aria-label="Age group" data-testid="doxy-ind" value={ind} onChange={(e) => setInd(e.target.value as "adult" | "peds")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult (100 q12h)</option><option value="peds">Peds (2.2 mg/kg q12h)</option></select>}
    {tab === "doxy-regimen" && ind === "peds" && <div data-testid="doxy-note" className="text-secondary">Weight-based only: no age floor/band applied — verify age eligibility against current labeling.</div>}
    {tab === "doxy-iv-conc" && <input aria-label="Dose (mg)" data-testid="doxy-iv-dose" value={ivDose} onChange={(e) => setIvDose(e.target.value)} className={inputCls} />}
    {tab === "doxy-iv-conc" && <input aria-label="Volume (mL)" data-testid="doxy-vol" value={vol} onChange={(e) => setVol(e.target.value)} className={inputCls} />}
    {tab === "doxy-fauc-mic" && <input aria-label="Daily dose (mg)" data-testid="doxy-daily" value={daily} onChange={(e) => setDailyOverride(e.target.value)} className={inputCls} />}
    {tab === "doxy-fauc-mic" && <input aria-label="Clearance CL (L/h)" data-testid="doxy-cl" value={cl} onChange={(e) => setCl(e.target.value)} className={inputCls} />}
    {tab === "doxy-fauc-mic" && <input aria-label="Free fraction fu" data-testid="doxy-fu" value={fu} onChange={(e) => setFu(e.target.value)} className={inputCls} />}
    {tab === "doxy-fauc-mic" && <input aria-label="MIC (mg/L)" data-testid="doxy-mic" value={mic} onChange={(e) => setMic(e.target.value)} className={inputCls} />}
    {!active.ok ? <div role="alert" data-testid="doxy-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="doxy-output">{tab === "doxy-regimen" && rRes.ok && `Daily=${rRes.dailyMg.toFixed(0)} mg${rRes.capped ? " (capped at 100 mg/dose)" : ""}`}{tab === "doxy-iv-conc" && iRes.ok && `Conc=${iRes.concMgMl.toFixed(2)} mg/mL (${iRes.withinWindow ? "OK 0.1-1.0" : "OUT OF RANGE 0.1-1.0"})`}{tab === "doxy-fauc-mic" && fRes.ok && `fAUC/MIC=${fRes.fAucMic.toFixed(1)} (${fRes.targetMet ? "Target >=25 met" : "Below 25 — target not met"})`}</div>{onCreateTable && <Button data-testid="doxy-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
