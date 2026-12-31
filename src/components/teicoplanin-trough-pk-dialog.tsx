import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTeicoLoadingDose, computeTeicoRenalInterval, computeTeicoTroughTarget, parseStrictFinite } from "../lib/teicoplanin-trough-pk-calc";
type Tab = "teico-loading-dose" | "teico-trough-target" | "teico-renal-interval";
export function TeicoplaninTroughPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("teico-loading-dose");
  const [wt, setWt] = useState("70"); const [cmin, setCmin] = useState("22"); const [ind, setInd] = useState<"standard" | "deep">("standard"); const [crcl, setCrcl] = useState("50");
  const lRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeTeicoLoadingDose({ weightKg: v }); }, [wt]);
  const tRes = useMemo(() => { const v = parseStrictFinite(cmin); return v === null ? { ok: false as const, error: "Trough must be finite." } : computeTeicoTroughTarget({ cminMgL: v, indication: ind }); }, [cmin, ind]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeTeicoRenalInterval({ crclMlMin: v }); }, [crcl]);
  const active = tab === "teico-loading-dose" ? lRes : tab === "teico-trough-target" ? tRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="Teicoplanin Trough PK"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["teico-loading-dose", "Load"], ["teico-trough-target", "Trough"], ["teico-renal-interval", "Renal"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tei-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "teico-loading-dose" && <input aria-label="Weight (kg)" data-testid="tei-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "teico-trough-target" && <div className="grid grid-cols-2 gap-2"><input aria-label="Trough Cmin (mg/L)" data-testid="tei-cmin" value={cmin} onChange={(e) => setCmin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><select aria-label="Indication" data-testid="tei-ind" value={ind} onChange={(e) => setInd(e.target.value as "standard" | "deep")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="standard">Standard (target &gt;=15)</option><option value="deep">Deep infection (target &gt;=20)</option></select></div>}
    {tab === "teico-renal-interval" && <input aria-label="CrCl (mL/min)" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tei-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tei-output">{tab === "teico-loading-dose" && lRes.ok && `Load=${lRes.perDoseMg.toFixed(0)} mg`}{tab === "teico-trough-target" && tRes.ok && `${tRes.status} (target >=${tRes.targetMin} mg/L, ${ind})`}{tab === "teico-renal-interval" && rRes.ok && rRes.interval}</div>{onCreateTable && <Button data-testid="tei-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
