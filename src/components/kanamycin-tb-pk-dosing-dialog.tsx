import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKanPeakTdm, computeKanRenalGate, computeKanWeightDose, parseStrictFinite } from "../lib/kanamycin-tb-pk-dosing-calc";
type Tab = "kan-weight-dose" | "kan-renal-gate" | "kan-peak-tdm";
export function KanamycinTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("kan-weight-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [pk, setPk] = useState("40");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeKanWeightDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeKanRenalGate({ crcl: v }); }, [crcl]);
  const tRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Peak must be finite." } : computeKanPeakTdm({ peakUgMl: v }); }, [pk]);
  const active = tab === "kan-weight-dose" ? wRes : tab === "kan-renal-gate" ? rRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="Kanamycin TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["kan-weight-dose", "Weight Dose"], ["kan-renal-gate", "Renal Gate"], ["kan-peak-tdm", "Peak TDM"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`kan-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "kan-weight-dose" && <input data-testid="kan-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "kan-renal-gate" && <input data-testid="kan-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "kan-peak-tdm" && <input data-testid="kan-pk" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="kan-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kan-output">{tab === "kan-weight-dose" && wRes.ok && `Dose=${wRes.doseMg.toFixed(0)}mg`}{tab === "kan-renal-gate" && rRes.ok && `CrCl=${rRes.crcl.toFixed(0)} · ${rRes.interval}`}{tab === "kan-peak-tdm" && tRes.ok && `Peak=${tRes.peakUgMl.toFixed(1)} · ${tRes.status}`}</div>{onCreateTable && <Button data-testid="kan-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
