import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeClrNtmDose, computeClrQtcGate, computeClrRenalGate, parseStrictFinite } from "../lib/clarithromycin-ntm-pk-dosing-calc";
type Tab = "clr-ntm-dose" | "clr-renal-gate" | "clr-qtc-gate";
export function ClarithromycinNtmPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("clr-ntm-dose");
  const [wt, setWt] = useState("65"); const [crcl, setCrcl] = useState("65"); const [qtc, setQtc] = useState("430");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeClrNtmDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeClrRenalGate({ crClMlMin: v }); }, [crcl]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qtc); return v === null ? { ok: false as const, error: "QTc must be finite." } : computeClrQtcGate({ qtcMs: v }); }, [qtc]);
  const active = tab === "clr-ntm-dose" ? dRes : tab === "clr-renal-gate" ? rRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="Clarithromycin NTM PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["clr-ntm-dose", "NTM Dose"], ["clr-renal-gate", "Renal Gate"], ["clr-qtc-gate", "QTc/CYP"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`clr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "clr-ntm-dose" && <input data-testid="clr-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "clr-renal-gate" && <input data-testid="clr-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "clr-qtc-gate" && <input data-testid="clr-qtc" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="clr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="clr-output">{tab === "clr-ntm-dose" && dRes.ok && `Dose=${dRes.doseMg}mg · ${dRes.schedule}`}{tab === "clr-renal-gate" && rRes.ok && `CrCl=${rRes.crClMlMin.toFixed(0)} · ${rRes.adjustment}`}{tab === "clr-qtc-gate" && qRes.ok && `QTc=${qRes.qtcMs.toFixed(0)}ms · ${qRes.status}`}</div>{onCreateTable && <Button data-testid="clr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
