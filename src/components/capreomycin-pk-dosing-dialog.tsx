import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCapRenalGate, computeCapSafetyGate, computeCapWeightDose, parseStrictFinite } from "../lib/capreomycin-pk-dosing-calc";
type Tab = "cap-weight-dose" | "cap-renal-gate" | "cap-safety-gate";
export function CapreomycinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cap-weight-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [k, setK] = useState("4.0"); const [aud, setAud] = useState("5");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeCapWeightDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeCapRenalGate({ crcl: v }); }, [crcl]);
  const sRes = useMemo(() => { const v = parseStrictFinite(k); return v === null ? { ok: false as const, error: "K+ must be finite." } : computeCapSafetyGate({ potassiumMeqL: v, auditoryShiftDb: parseStrictFinite(aud) ?? Number.NaN }); }, [k, aud]);
  const active = tab === "cap-weight-dose" ? wRes : tab === "cap-renal-gate" ? rRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Capreomycin PK Dosing Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cap-weight-dose", "Weight Dose"], ["cap-renal-gate", "Renal Gate"], ["cap-safety-gate", "Safety Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cap-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cap-weight-dose" && <input data-testid="cap-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "cap-renal-gate" && <input data-testid="cap-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "cap-safety-gate" && <><input data-testid="cap-k" value={k} onChange={(e) => setK(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="cap-aud" value={aud} onChange={(e) => setAud(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {!active.ok ? <div role="alert" data-testid="cap-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cap-output">{tab === "cap-weight-dose" && wRes.ok && `Dose=${wRes.doseMg.toFixed(0)}mg`}{tab === "cap-renal-gate" && rRes.ok && `CrCl=${rRes.crcl.toFixed(0)} · ${rRes.interval}`}{tab === "cap-safety-gate" && sRes.ok && `K=${sRes.potassiumMeqL.toFixed(1)} · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="cap-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
