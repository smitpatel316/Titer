import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDoxyFaucMic, computeDoxyIvConc, computeDoxyRegimen, parseStrictFinite } from "../lib/doxycycline-pk-dosing-calc";
type Tab = "doxy-regimen" | "doxy-iv-conc" | "doxy-fauc-mic";
export function DoxycyclinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("doxy-regimen");
  const [ind, setInd] = useState<"adult" | "peds">("adult"); const [wt, setWt] = useState("20"); const [vol, setVol] = useState("250"); const [mic, setMic] = useState("0.25");
  const rRes = useMemo(() => { if (ind === "adult") return computeDoxyRegimen({ indication: ind }); const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeDoxyRegimen({ indication: ind, weightKg: v }); }, [ind, wt]);
  const iRes = useMemo(() => { const v = parseStrictFinite(vol); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeDoxyIvConc({ volumeMl: v }); }, [vol]);
  const fRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeDoxyFaucMic({ micMgL: v }); }, [mic]);
  const active = tab === "doxy-regimen" ? rRes : tab === "doxy-iv-conc" ? iRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Doxycycline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["doxy-regimen", "Regimen"], ["doxy-iv-conc", "IV Conc"], ["doxy-fauc-mic", "fAUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`doxy-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "doxy-regimen" && ind === "peds" && <input aria-label="Weight (kg)" data-testid="doxy-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "doxy-regimen" && <select aria-label="Age group" data-testid="doxy-ind" value={ind} onChange={(e) => setInd(e.target.value as "adult" | "peds")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult (100 q12h)</option><option value="peds">Peds (2.2 mg/kg q12h)</option></select>}
    {tab === "doxy-iv-conc" && <input data-testid="doxy-vol" value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "doxy-fauc-mic" && <input data-testid="doxy-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="doxy-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="doxy-output">{tab === "doxy-regimen" && rRes.ok && `Daily=${rRes.dailyMg.toFixed(0)} mg`}{tab === "doxy-iv-conc" && iRes.ok && `Conc=${iRes.concMgMl.toFixed(2)} mg/mL`}{tab === "doxy-fauc-mic" && fRes.ok && `fAUC/MIC=${fRes.fAucMic.toFixed(1)}`}</div>{onCreateTable && <Button data-testid="doxy-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
