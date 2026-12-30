import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePlazoDose, computePlazoRenalGate, computePlazoTroughTdm, parseStrictFinite } from "../lib/plazomicin-tdm-pk-calc";
type Tab = "plazo-dose" | "plazo-renal-gate" | "plazo-trough-tdm";
export function PlazomicinTdmPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("plazo-dose");
  const [wt, setWt] = useState("70"); const [crcl, setCrcl] = useState("45"); const [tr, setTr] = useState("2.2");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computePlazoDose({ weightKg: v }); }, [wt]);
  const gRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computePlazoRenalGate({ crclMlMin: v }); }, [crcl]);
  const tRes = useMemo(() => { const v = parseStrictFinite(tr); return v === null ? { ok: false as const, error: "Trough must be finite." } : computePlazoTroughTdm({ troughUgMl: v }); }, [tr]);
  const active = tab === "plazo-dose" ? dRes : tab === "plazo-renal-gate" ? gRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="Plazomicin TDM PK"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["plazo-dose", "Dose"], ["plazo-renal-gate", "Renal Gate"], ["plazo-trough-tdm", "Trough TDM"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`plz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "plazo-dose" && <input data-testid="plz-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "plazo-renal-gate" && <input data-testid="plz-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "plazo-trough-tdm" && <input data-testid="plz-tr" value={tr} onChange={(e) => setTr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="plz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="plz-output">{tab === "plazo-dose" && dRes.ok && `Dose=${dRes.doseMg.toFixed(0)} mg`}{tab === "plazo-renal-gate" && gRes.ok && gRes.status}{tab === "plazo-trough-tdm" && tRes.ok && tRes.status}</div>{onCreateTable && <Button data-testid="plz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
