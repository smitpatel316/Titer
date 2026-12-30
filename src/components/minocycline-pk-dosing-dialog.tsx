import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMinoFaucMic, computeMinoIvConc, computeMinoRegimen, parseStrictFinite } from "../lib/minocycline-pk-dosing-calc";
type Tab = "mino-regimen" | "mino-iv-conc" | "mino-fauc-mic";
export function MinocyclinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mino-regimen");
  const [ind, setInd] = useState<"standard" | "acinetobacter">("standard"); const [vol, setVol] = useState("500"); const [mic, setMic] = useState("0.5");
  const rRes = useMemo(() => computeMinoRegimen({ indication: ind }), [ind]);
  const iRes = useMemo(() => { const v = parseStrictFinite(vol); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeMinoIvConc({ volumeMl: v }); }, [vol]);
  const fRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeMinoFaucMic({ micMgL: v }); }, [mic]);
  const active = tab === "mino-regimen" ? rRes : tab === "mino-iv-conc" ? iRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Minocycline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mino-regimen", "Regimen"], ["mino-iv-conc", "IV Conc"], ["mino-fauc-mic", "fAUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mino-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mino-regimen" && <select data-testid="mino-ind" value={ind} onChange={(e) => setInd(e.target.value as "standard" | "acinetobacter")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="standard">Standard (200/100 q12h)</option><option value="acinetobacter">High-Dose CRAB (200 q12h)</option></select>}
    {tab === "mino-iv-conc" && <input data-testid="mino-vol" value={vol} onChange={(e) => setVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "mino-fauc-mic" && <input data-testid="mino-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="mino-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mino-output">{tab === "mino-regimen" && rRes.ok && `Load=${rRes.loadMg} / Maint=${rRes.maintMg} mg`}{tab === "mino-iv-conc" && iRes.ok && `Conc=${iRes.concMgMl.toFixed(2)} mg/mL`}{tab === "mino-fauc-mic" && fRes.ok && `fAUC/MIC=${fRes.fAucMic.toFixed(1)}`}</div>{onCreateTable && <Button data-testid="mino-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
