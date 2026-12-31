import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCycPeakTdm, computeCycRenalGate, computeCycWeightDose, parseStrictFinite } from "../lib/cycloserine-pk-dosing-calc";
type Tab = "cyc-weight-dose" | "cyc-renal-gate" | "cyc-peak-tdm";
export function CycloserinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cyc-weight-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [pk, setPk] = useState("27"); const [mgkg, setMgkg] = useState("12.5");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); const d = parseStrictFinite(mgkg); return v === null || d === null ? { ok: false as const, error: "Weight and mg/kg must be finite." } : computeCycWeightDose({ weightKg: v, mgPerKg: d }); }, [wt, mgkg]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeCycRenalGate({ crcl: v }); }, [crcl]);
  const tRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Peak must be finite." } : computeCycPeakTdm({ peakUgMl: v }); }, [pk]);
  const active = tab === "cyc-weight-dose" ? wRes : tab === "cyc-renal-gate" ? rRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="Cycloserine PK Dosing Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cyc-weight-dose", "Weight Dose"], ["cyc-renal-gate", "Renal Gate"], ["cyc-peak-tdm", "Peak TDM"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cyc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cyc-weight-dose" && <><label className="flex flex-col gap-1 text-xs text-secondary">Weight (kg)<input data-testid="cyc-wt" aria-label="Weight (kg)" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Target dose (mg/kg/day)<input data-testid="cyc-mgkg" aria-label="Target dose (mg/kg/day)" value={mgkg} onChange={(e) => setMgkg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cyc-renal-gate" && <label className="flex flex-col gap-1 text-xs text-secondary">CrCl (mL/min)<input data-testid="cyc-crcl" aria-label="CrCl (mL/min)" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "cyc-peak-tdm" && <label className="flex flex-col gap-1 text-xs text-secondary">Peak (ug/mL)<input data-testid="cyc-pk" aria-label="Peak (ug/mL)" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="cyc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cyc-output">{tab === "cyc-weight-dose" && wRes.ok && `Dose=${wRes.dailyMg.toFixed(0)}mg · Caps=${wRes.caps250}`}{tab === "cyc-renal-gate" && rRes.ok && `CrCl=${rRes.crcl.toFixed(0)} · ${rRes.guidance}`}{tab === "cyc-peak-tdm" && tRes.ok && `Peak=${tRes.peakUgMl.toFixed(1)} · ${tRes.status}`}</div>{onCreateTable && <Button data-testid="cyc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
