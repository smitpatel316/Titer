import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeInhPeakTdm, computeInhSafetyGate, computeInhWeightDose, parseStrictFinite } from "../lib/isoniazid-tb-pk-dosing-calc";
type Tab = "inh-weight-dose" | "inh-peak-tdm" | "inh-safety-gate";
export function IsoniazidTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("inh-weight-dose");
  const [wt, setWt] = useState("60"); const [c2, setC2] = useState("4.5"); const [alt, setAlt] = useState("1.0");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeInhWeightDose({ weightKg: v }); }, [wt]);
  const tRes = useMemo(() => { const v = parseStrictFinite(c2); return v === null ? { ok: false as const, error: "Peak must be finite." } : computeInhPeakTdm({ c2hUgMl: v }); }, [c2]);
  const sRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT/ULN must be finite." } : computeInhSafetyGate({ altUln: v }); }, [alt]);
  const active = tab === "inh-weight-dose" ? dRes : tab === "inh-peak-tdm" ? tRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Isoniazid TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["inh-weight-dose", "Weight Dose"], ["inh-peak-tdm", "NAT2 Peak"], ["inh-safety-gate", "Safety Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`inh-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "inh-weight-dose" && <input data-testid="inh-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "inh-peak-tdm" && <input data-testid="inh-c2" value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "inh-safety-gate" && <input data-testid="inh-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="inh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="inh-output">{tab === "inh-weight-dose" && dRes.ok && `Dose=${dRes.doseMg}mg`}{tab === "inh-peak-tdm" && tRes.ok && `C2h=${tRes.c2hUgMl.toFixed(1)} · ${tRes.status}`}{tab === "inh-safety-gate" && sRes.ok && `ALT=${sRes.altUln.toFixed(1)} · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="inh-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
