import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTigeFaucMic, computeTigeInfusionRate, computeTigeRegimen, parseStrictFinite } from "../lib/tigecycline-pk-dosing-calc";
type Tab = "tige-regimen" | "tige-infusion-rate" | "tige-fauc-mic";
export function TigecyclinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tige-regimen");
  const [modeName, setModeName] = useState<"standard" | "high-dose" | "child-pugh-c">("standard"); const [vol, setVol] = useState("100"); const [mic, setMic] = useState("0.5");
  const rRes = useMemo(() => computeTigeRegimen({ modeName }), [modeName]);
  const iRes = useMemo(() => { const v = parseStrictFinite(vol); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeTigeInfusionRate({ volumeMl: v }); }, [vol]);
  const fRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeTigeFaucMic({ micMgL: v }); }, [mic]);
  const active = tab === "tige-regimen" ? rRes : tab === "tige-infusion-rate" ? iRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Tigecycline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tige-regimen", "Regimen"], ["tige-infusion-rate", "Infusion"], ["tige-fauc-mic", "fAUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tige-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tige-regimen" && <select data-testid="tige-reg" value={modeName} onChange={(e) => setModeName(e.target.value as "standard" | "high-dose" | "child-pugh-c")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="standard">Standard (100/50 q12h)</option><option value="high-dose">High-Dose (200/100 q12h)</option><option value="child-pugh-c">Child-Pugh C (100/25 q12h)</option></select>}
    {tab === "tige-infusion-rate" && <input data-testid="tige-vol" value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tige-fauc-mic" && <input data-testid="tige-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tige-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tige-output">{tab === "tige-regimen" && rRes.ok && `Load=${rRes.loadMg} / Maint=${rRes.maintMg} mg`}{tab === "tige-infusion-rate" && iRes.ok && `Conc=${iRes.concMgMl.toFixed(2)} mg/mL`}{tab === "tige-fauc-mic" && fRes.ok && `fAUC/MIC=${fRes.fAucMic.toFixed(2)}`}</div>{onCreateTable && <Button data-testid="tige-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
