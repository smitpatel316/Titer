import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAnidulafunginAucMic, computeAnidulafunginDose, computeAnidulafunginInfusion, parseStrictFinite } from "../lib/anidulafungin-pk-dosing-calc";
type Tab = "anidulafungin-dose" | "anidulafungin-infusion-rate" | "anidulafungin-auc-mic";
export function AnidulafunginPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("anidulafungin-dose");
  const [ind, setInd] = useState<"candidemia" | "esophageal">("candidemia"); const [dose, setDose] = useState("100"); const [min, setMin] = useState("95"); const [mic, setMic] = useState("0.03");
  const dRes = useMemo(() => computeAnidulafunginDose({ indication: ind }), [ind]);
  const iRes = useMemo(() => { const d = parseStrictFinite(dose), m = parseStrictFinite(min); return d === null || m === null ? { ok: false as const, error: "Inputs must be finite." } : computeAnidulafunginInfusion({ doseMg: d, durationMin: m }); }, [dose, min]);
  const aRes = useMemo(() => { const d = parseStrictFinite(dose), m = parseStrictFinite(mic); return d === null || m === null ? { ok: false as const, error: "Inputs must be finite." } : computeAnidulafunginAucMic({ doseMg: d, micMgL: m }); }, [dose, mic]);
  const active = tab === "anidulafungin-dose" ? dRes : tab === "anidulafungin-infusion-rate" ? iRes : aRes;
  return (<Dialog open={open} onClose={onClose} title="Anidulafungin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["anidulafungin-dose", "Dose"], ["anidulafungin-infusion-rate", "Infusion"], ["anidulafungin-auc-mic", "AUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`anid-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "anidulafungin-dose" && <select data-testid="anid-ind" value={ind} onChange={(e) => setInd(e.target.value as "candidemia" | "esophageal")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="candidemia">Candidemia (200/100)</option><option value="esophageal">Esophageal (100/50)</option></select>}
    {tab === "anidulafungin-infusion-rate" && <div className="grid grid-cols-2 gap-2"><input data-testid="anid-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={min} onChange={(e) => setMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "anidulafungin-auc-mic" && <div className="grid grid-cols-2 gap-2"><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="anid-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="anid-output">{tab === "anidulafungin-dose" && dRes.ok && `Load=${dRes.loadMg} / Maint=${dRes.maintMg} mg`}{tab === "anidulafungin-infusion-rate" && iRes.ok && `Rate=${iRes.rateMgMin.toFixed(2)} mg/min`}{tab === "anidulafungin-auc-mic" && aRes.ok && `AUC/MIC=${aRes.aucMicRatio.toFixed(0)}`}</div>{onCreateTable && <Button data-testid="anid-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
