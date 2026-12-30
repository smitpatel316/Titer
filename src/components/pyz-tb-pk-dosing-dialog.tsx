import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePyzAltUricGate, computePyzRenalGate, computePyzWeightDose, parseStrictFinite } from "../lib/pyz-tb-pk-dosing-calc";
type Tab = "pyz-weight-dose" | "pyz-renal-gate" | "pyz-alt-uric-gate";
export function PyzTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pyz-weight-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [alt, setAlt] = useState("1.2");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computePyzWeightDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computePyzRenalGate({ crcl: v }); }, [crcl]);
  const gRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT/ULN must be finite." } : computePyzAltUricGate({ altUln: v }); }, [alt]);
  const active = tab === "pyz-weight-dose" ? wRes : tab === "pyz-renal-gate" ? rRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="Pyrazinamide TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pyz-weight-dose", "Weight Dose"], ["pyz-renal-gate", "Renal Gate"], ["pyz-alt-uric-gate", "ALT/Uric Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pyz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pyz-weight-dose" && <input data-testid="pyz-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "pyz-renal-gate" && <input data-testid="pyz-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "pyz-alt-uric-gate" && <input data-testid="pyz-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="pyz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pyz-output">{tab === "pyz-weight-dose" && wRes.ok && `Dose=${wRes.doseMg.toFixed(0)}mg`}{tab === "pyz-renal-gate" && rRes.ok && `CrCl=${rRes.crcl.toFixed(0)} · ${rRes.schedule}`}{tab === "pyz-alt-uric-gate" && gRes.ok && `ALT=${gRes.altUln.toFixed(1)} · ${gRes.status}`}</div>{onCreateTable && <Button data-testid="pyz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
