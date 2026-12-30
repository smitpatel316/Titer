import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTediFaucMic, computeTediInfusionRate, computeTediRegimen, parseStrictFinite } from "../lib/tedizolid-pk-dosing-calc";
type Tab = "tedi-regimen" | "tedi-infusion-rate" | "tedi-fauc-mic";
export function TedizolidPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tedi-regimen");
  const [route, setRoute] = useState<"iv" | "po">("iv"); const [min, setMin] = useState("60"); const [mic, setMic] = useState("0.5");
  const rRes = useMemo(() => computeTediRegimen({ route }), [route]);
  const iRes = useMemo(() => { const v = parseStrictFinite(min); return v === null ? { ok: false as const, error: "Duration must be finite." } : computeTediInfusionRate({ durationMin: v }); }, [min]);
  const fRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeTediFaucMic({ micMgL: v }); }, [mic]);
  const active = tab === "tedi-regimen" ? rRes : tab === "tedi-infusion-rate" ? iRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Tedizolid PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tedi-regimen", "Regimen"], ["tedi-infusion-rate", "Infusion"], ["tedi-fauc-mic", "fAUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tedi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tedi-regimen" && <select data-testid="tedi-route" value={route} onChange={(e) => setRoute(e.target.value as "iv" | "po")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="iv">IV (200 mg q24h ×6d)</option><option value="po">PO (200 mg q24h ×6d)</option></select>}
    {tab === "tedi-infusion-rate" && <input data-testid="tedi-min" value={min} onChange={(e) => setMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tedi-fauc-mic" && <input data-testid="tedi-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tedi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tedi-output">{tab === "tedi-regimen" && rRes.ok && `Total=${rRes.totalMg} mg`}{tab === "tedi-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(0)} mL/hr`}{tab === "tedi-fauc-mic" && fRes.ok && `fAUC/MIC=${fRes.fAucMic.toFixed(2)}`}</div>{onCreateTable && <Button data-testid="tedi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
