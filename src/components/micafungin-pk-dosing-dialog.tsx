import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMicafunginAucMic, computeMicafunginDose, computeMicafunginInfusion, parseStrictFinite } from "../lib/micafungin-pk-dosing-calc";
type Tab = "micafungin-indication-dose" | "micafungin-infusion-rate" | "micafungin-auc-mic";
export function MicafunginPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("micafungin-indication-dose");
  const [wt, setWt] = useState("70"); const [dose, setDose] = useState("100"); const [mic, setMic] = useState("0.03");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeMicafunginDose({ weightKg: v }); }, [wt]);
  const iRes = useMemo(() => { const v = parseStrictFinite(dose); return v === null ? { ok: false as const, error: "Dose must be finite." } : computeMicafunginInfusion({ doseMg: v }); }, [dose]);
  const aRes = useMemo(() => { const d = parseStrictFinite(dose), m = parseStrictFinite(mic); return d === null || m === null ? { ok: false as const, error: "Inputs must be finite." } : computeMicafunginAucMic({ doseMg: d, micMgL: m }); }, [dose, mic]);
  const active = tab === "micafungin-indication-dose" ? dRes : tab === "micafungin-infusion-rate" ? iRes : aRes;
  return (<Dialog open={open} onClose={onClose} title="Micafungin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["micafungin-indication-dose", "Dose"], ["micafungin-infusion-rate", "Infusion"], ["micafungin-auc-mic", "AUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mica-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "micafungin-indication-dose" && <input data-testid="mica-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "micafungin-infusion-rate" && <input data-testid="mica-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "micafungin-auc-mic" && <div className="grid grid-cols-2 gap-2"><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="mica-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mica-output">{tab === "micafungin-indication-dose" && dRes.ok && `Dose=${dRes.doseMg.toFixed(0)} mg`}{tab === "micafungin-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(1)} mL/hr`}{tab === "micafungin-auc-mic" && aRes.ok && `AUC/MIC=${aRes.aucMicRatio.toFixed(0)}`}</div>{onCreateTable && <Button data-testid="mica-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
