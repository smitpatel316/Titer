import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEmbOpticGate, computeEmbRenalGate, computeEmbWeightDose, parseStrictFinite } from "../lib/ethambutol-tb-pk-dosing-calc";
type Tab = "emb-weight-dose" | "emb-renal-gate" | "emb-optic-gate";
export function EthambutolTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("emb-weight-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("65"); const [vc, setVc] = useState("none");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeEmbWeightDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeEmbRenalGate({ crClMlMin: v }); }, [crcl]);
  const oRes = useMemo(() => computeEmbOpticGate({ visionChange: vc }), [vc]);
  const active = tab === "emb-weight-dose" ? dRes : tab === "emb-renal-gate" ? rRes : oRes;
  return (<Dialog open={open} onClose={onClose} title="Ethambutol TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["emb-weight-dose", "Weight Dose"], ["emb-renal-gate", "Renal Gate"], ["emb-optic-gate", "Optic Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`emb-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "emb-weight-dose" && <input data-testid="emb-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "emb-renal-gate" && <input data-testid="emb-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "emb-optic-gate" && <select data-testid="emb-vc" value={vc} onChange={(e) => setVc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="none">None (Normal)</option><option value="mild">Mild Color/Acuity Shift</option><option value="loss">Visual Loss / Neuritis</option></select>}
    {!active.ok ? <div role="alert" data-testid="emb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="emb-output">{tab === "emb-weight-dose" && dRes.ok && `Dose=${dRes.roundedMg}mg`}{tab === "emb-renal-gate" && rRes.ok && `CrCl=${rRes.crClMlMin.toFixed(0)} · ${rRes.schedule}`}{tab === "emb-optic-gate" && oRes.ok && `Optic=${oRes.status}`}</div>{onCreateTable && <Button data-testid="emb-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
