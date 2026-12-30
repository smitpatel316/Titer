import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMetroAucMic, computeMetroInfusionRate, computeMetroRegimen, parseStrictFinite } from "../lib/metronidazole-pk-dosing-calc";
type Tab = "metro-regimen" | "metro-infusion-rate" | "metro-auc-mic";
export function MetronidazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("metro-regimen");
  const [ind, setInd] = useState<"anaerobic" | "cdiff" | "hepatic-c">("anaerobic"); const [min, setMin] = useState("60"); const [mic, setMic] = useState("2");
  const rRes = useMemo(() => computeMetroRegimen({ indication: ind }), [ind]);
  const iRes = useMemo(() => { const v = parseStrictFinite(min); return v === null ? { ok: false as const, error: "Duration must be finite." } : computeMetroInfusionRate({ durationMin: v }); }, [min]);
  const aRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeMetroAucMic({ micMgL: v }); }, [mic]);
  const active = tab === "metro-regimen" ? rRes : tab === "metro-infusion-rate" ? iRes : aRes;
  return (<Dialog open={open} onClose={onClose} title="Metronidazole PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["metro-regimen", "Regimen"], ["metro-infusion-rate", "Infusion"], ["metro-auc-mic", "AUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`metro-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "metro-regimen" && <select data-testid="metro-ind" value={ind} onChange={(e) => setInd(e.target.value as "anaerobic" | "cdiff" | "hepatic-c")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="anaerobic">Anaerobic (500 q8h)</option><option value="cdiff">C. diff (500 PO q8h)</option><option value="hepatic-c">Child-Pugh C (500 q12h)</option></select>}
    {tab === "metro-infusion-rate" && <input data-testid="metro-min" value={min} onChange={(e) => setMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "metro-auc-mic" && <input data-testid="metro-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="metro-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="metro-output">{tab === "metro-regimen" && rRes.ok && `Daily=${rRes.dailyMg} mg`}{tab === "metro-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(0)} mL/hr`}{tab === "metro-auc-mic" && aRes.ok && `AUC/MIC=${aRes.aucMicRatio.toFixed(1)}`}</div>{onCreateTable && <Button data-testid="metro-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
