import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLevFaucMic, computeLevRenalGate, computeLevTbRegimen, parseStrictFinite } from "../lib/levofloxacin-tb-pk-dosing-calc";
type Tab = "lev-tb-regimen" | "lev-renal-gate" | "lev-fauc-mic";
export function LevofloxacinTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("lev-tb-regimen");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [auc, setAuc] = useState("85");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeLevTbRegimen({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeLevRenalGate({ crcl: v }); }, [crcl]);
  const fRes = useMemo(() => { const v = parseStrictFinite(auc); return v === null ? { ok: false as const, error: "fAUC must be finite." } : computeLevFaucMic({ fAuc24: v }); }, [auc]);
  const active = tab === "lev-tb-regimen" ? dRes : tab === "lev-renal-gate" ? rRes : fRes;
  return (<Dialog open={open} onClose={onClose} title="Levofloxacin TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["lev-tb-regimen", "Regimen"], ["lev-renal-gate", "Renal Gate"], ["lev-fauc-mic", "fAUC/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`lev-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "lev-tb-regimen" && <input data-testid="lev-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "lev-renal-gate" && <input data-testid="lev-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "lev-fauc-mic" && <input data-testid="lev-auc" value={auc} onChange={(e) => setAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="lev-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lev-output">{tab === "lev-tb-regimen" && dRes.ok && `Dose=${dRes.doseMg}mg`}{tab === "lev-renal-gate" && rRes.ok && `CrCl=${rRes.crcl.toFixed(0)} · ${rRes.interval}`}{tab === "lev-fauc-mic" && fRes.ok && `Ratio=${fRes.ratio.toFixed(1)} · ${fRes.status}`}</div>{onCreateTable && <Button data-testid="lev-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
