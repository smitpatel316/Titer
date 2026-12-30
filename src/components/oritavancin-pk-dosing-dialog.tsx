import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOritaFaucMic, computeOritaInfusion, computeOritaRegimen, parseStrictFinite } from "../lib/oritavancin-pk-dosing-calc";
type Tab = "orita-regimen" | "orita-infusion-rate" | "orita-fauc-mic";
export function OritavancinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("orita-regimen");
  const [prod, setProd] = useState<"orbactiv" | "kimyrsa">("orbactiv"); const [bag, setBag] = useState("1000"); const [mic, setMic] = useState("0.12");
  const rRes = useMemo(() => computeOritaRegimen({ product: prod }), [prod]);
  const iRes = useMemo(() => { const v = parseStrictFinite(bag); return v === null ? { ok: false as const, error: "Bag mL must be finite." } : computeOritaInfusion({ bagMl: v, product: prod }); }, [bag, prod]);
  const fRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeOritaFaucMic({ micMgL: v }); }, [mic]);
  const active = tab === "orita-regimen" ? rRes : tab === "orita-infusion-rate" ? iRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Oritavancin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["orita-regimen", "Regimen"], ["orita-infusion-rate", "Infusion"], ["orita-fauc-mic", "fAUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ori-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "orita-regimen" && <select data-testid="ori-prod" value={prod} onChange={(e) => setProd(e.target.value as "orbactiv" | "kimyrsa")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="orbactiv">Orbactiv (3h D5W)</option><option value="kimyrsa">Kimyrsa (1h D5W/NS)</option></select>}
    {tab === "orita-infusion-rate" && <input data-testid="ori-bag" value={bag} onChange={(e) => setBag(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "orita-fauc-mic" && <input data-testid="ori-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="ori-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ori-output">{tab === "orita-regimen" && rRes.ok && `Dose=${rRes.doseMg} mg`}{tab === "orita-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(1)} mL/h`}{tab === "orita-fauc-mic" && fRes.ok && `fAUC/MIC=${fRes.ratio.toFixed(1)}`}</div>{onCreateTable && <Button data-testid="ori-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
