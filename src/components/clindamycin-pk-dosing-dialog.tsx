import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClindaDose, computeClindaInfusionRate, computeClindaIvConc, parseStrictFinite } from "../lib/clindamycin-pk-dosing-calc";
type Tab = "clinda-dose" | "clinda-iv-conc" | "clinda-infusion-rate";
export function ClindamycinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("clinda-dose");
  const [ind, setInd] = useState<"adult" | "peds">("adult"); const [wt, setWt] = useState("70"); const [vol, setVol] = useState("50"); const [min, setMin] = useState("30");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeClindaDose({ weightKg: v, indication: ind }); }, [wt, ind]);
  const cRes = useMemo(() => { const v = parseStrictFinite(vol); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeClindaIvConc({ volumeMl: v }); }, [vol]);
  const rRes = useMemo(() => { const v = parseStrictFinite(min); return v === null ? { ok: false as const, error: "Duration must be finite." } : computeClindaInfusionRate({ durationMin: v }); }, [min]);
  const active = tab === "clinda-dose" ? dRes : tab === "clinda-iv-conc" ? cRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="Clindamycin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["clinda-dose", "Dose"], ["clinda-iv-conc", "IV Conc"], ["clinda-infusion-rate", "Rate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`clinda-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "clinda-dose" && <select aria-label="Age group" data-testid="clinda-ind" value={ind} onChange={(e) => setInd(e.target.value as "adult" | "peds")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult (600 mg IV q8h)</option><option value="peds">Peds (30 mg/kg/day div q8h)</option></select>}
    {tab === "clinda-dose" && <input data-testid="clinda-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "clinda-iv-conc" && <input data-testid="clinda-vol" value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "clinda-infusion-rate" && <input data-testid="clinda-min" value={min} onChange={(e) => setMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="clinda-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="clinda-output">{tab === "clinda-dose" && dRes.ok && `Daily=${dRes.dailyMg.toFixed(0)} mg`}{tab === "clinda-iv-conc" && cRes.ok && `Conc=${cRes.concMgMl.toFixed(1)} mg/mL`}{tab === "clinda-infusion-rate" && rRes.ok && `Rate=${rRes.rateMgMin.toFixed(1)} mg/min`}</div>{onCreateTable && <Button data-testid="clinda-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
