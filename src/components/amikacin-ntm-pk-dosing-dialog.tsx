import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAmkNtmDose, computeAmkSafetyGate, computeAmkTdmGate, parseStrictFinite } from "../lib/amikacin-ntm-pk-dosing-calc";
type Tab = "amk-ntm-dose" | "amk-tdm-gate" | "amk-safety-gate";
export function AmikacinNtmPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("amk-ntm-dose");
  const [wt, setWt] = useState("60"); const [pk, setPk] = useState("42"); const [db, setDb] = useState("0");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeAmkNtmDose({ weightKg: v }); }, [wt]);
  const tRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Peak must be finite." } : computeAmkTdmGate({ peakUgMl: v }); }, [pk]);
  const sRes = useMemo(() => { const v = parseStrictFinite(db); return v === null ? { ok: false as const, error: "Shift dB must be finite." } : computeAmkSafetyGate({ hearingShiftDb: v }); }, [db]);
  const active = tab === "amk-ntm-dose" ? dRes : tab === "amk-tdm-gate" ? tRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Amikacin NTM PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["amk-ntm-dose", "NTM Dose"], ["amk-tdm-gate", "Peak/Trough"], ["amk-safety-gate", "Audio/Renal"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`amk-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "amk-ntm-dose" && <input data-testid="amk-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "amk-tdm-gate" && <input data-testid="amk-pk" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "amk-safety-gate" && <input data-testid="amk-db" value={db} onChange={(e) => setDb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="amk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="amk-output">{tab === "amk-ntm-dose" && dRes.ok && `Dose=${dRes.doseMg}mg (${dRes.schedule})`}{tab === "amk-tdm-gate" && tRes.ok && `Peak=${tRes.peakUgMl.toFixed(1)} · ${tRes.status}`}{tab === "amk-safety-gate" && sRes.ok && `Shift=${sRes.hearingShiftDb.toFixed(0)}dB · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="amk-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
