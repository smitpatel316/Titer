import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCeftoloFtMic, computeCeftoloInfusionRate, computeCeftoloRenalDose, parseStrictFinite } from "../lib/ceftolozane-tazo-pkpd-calc";
type Tab = "ceftolo-ft-mic" | "ceftolo-renal-dose" | "ceftolo-infusion-rate";
export function CeftolozaneTazoPkpdDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ceftolo-ft-mic");
  const [crcl, setCrcl] = useState("70"); const [ind, setInd] = useState<"pneumonia" | "cuti">("pneumonia"); const [bag, setBag] = useState("100"); const [dur, setDur] = useState("1");
  const fRes = useMemo(() => { const c = parseStrictFinite(crcl); return c === null ? { ok: false as const, error: "CrCl must be finite." } : computeCeftoloFtMic({ doseG: 3, intervalHr: 8, infusionHr: 1, crclMlMin: c, weightKg: 70, micMgL: 4 }); }, [crcl]);
  const rRes = useMemo(() => { const c = parseStrictFinite(crcl); return c === null ? { ok: false as const, error: "CrCl must be finite." } : computeCeftoloRenalDose({ crclMlMin: c, indication: ind }); }, [crcl, ind]);
  const iRes = useMemo(() => { const b = parseStrictFinite(bag), d = parseStrictFinite(dur); return b === null || d === null ? { ok: false as const, error: "Inputs must be finite." } : computeCeftoloInfusionRate({ bagVolumeMl: b, durationHr: d }); }, [bag, dur]);
  const active = tab === "ceftolo-ft-mic" ? fRes : tab === "ceftolo-renal-dose" ? rRes : iRes;
  return (<Dialog open={open} onClose={onClose} title="Ceftolozane-Tazobactam PK/PD"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ceftolo-ft-mic", "fT > MIC"], ["ceftolo-renal-dose", "Renal"], ["ceftolo-infusion-rate", "Pump"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ctz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ceftolo-ft-mic" && <input data-testid="ctz-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ceftolo-renal-dose" && <div className="grid grid-cols-2 gap-2"><input data-testid="ctz-renal-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><select data-testid="ctz-ind" value={ind} onChange={(e) => setInd(e.target.value as "pneumonia" | "cuti")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="pneumonia">Pneumonia</option><option value="cuti">cUTI / cIAI</option></select></div>}
    {tab === "ceftolo-infusion-rate" && <div className="grid grid-cols-2 gap-2"><input value={bag} onChange={(e) => setBag(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={dur} onChange={(e) => setDur(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="ctz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ctz-output">{tab === "ceftolo-ft-mic" && fRes.ok && `fT>MIC=${fRes.ftAboveMicPct.toFixed(1)}% (assumes 3 g q8h, 1 h infusion, 70 kg, MIC 4 mg/L)`}{tab === "ceftolo-renal-dose" && rRes.ok && `${rRes.recommendedRegimen} (${ind})`}{tab === "ceftolo-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(0)} mL/hr`}</div>{onCreateTable && <Button data-testid="ctz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
