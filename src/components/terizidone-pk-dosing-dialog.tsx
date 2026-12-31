import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTrzPeakTdm, computeTrzRenalGate, computeTrzWeightDose, parseStrictFinite } from "../lib/terizidone-pk-dosing-calc";
type Tab = "trz-weight-dose" | "trz-renal-gate" | "trz-peak-tdm";
export function TerizidonePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("trz-weight-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [pk, setPk] = useState("27"); const [mgkg, setMgkg] = useState("12.5");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeTrzWeightDose({ weightKg: v, mgPerKg: parseStrictFinite(mgkg) ?? Number.NaN }); }, [wt, mgkg]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeTrzRenalGate({ crcl: v }); }, [crcl]);
  const tRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Peak must be finite." } : computeTrzPeakTdm({ peakUgMl: v }); }, [pk]);
  const active = tab === "trz-weight-dose" ? wRes : tab === "trz-renal-gate" ? rRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="Terizidone PK Dosing Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["trz-weight-dose", "Weight Dose"], ["trz-renal-gate", "Renal Gate"], ["trz-peak-tdm", "Peak TDM"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`trz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "trz-weight-dose" && <><input aria-label="Weight (kg)" data-testid="trz-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input aria-label="Target mg/kg/day" data-testid="trz-mgkg" value={mgkg} onChange={(e) => setMgkg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "trz-renal-gate" && <input aria-label="CrCl (mL/min)" data-testid="trz-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "trz-peak-tdm" && <input aria-label="Peak (ug/mL)" data-testid="trz-pk" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="trz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="trz-output">{tab === "trz-weight-dose" && wRes.ok && `Dose=${wRes.dailyMg.toFixed(0)}mg · Caps=${wRes.caps250}`}{tab === "trz-renal-gate" && rRes.ok && `CrCl=${rRes.crcl.toFixed(0)} · ${rRes.guidance}`}{tab === "trz-peak-tdm" && tRes.ok && `Peak=${tRes.peakUgMl.toFixed(1)} · ${tRes.status}`}</div>{onCreateTable && <Button data-testid="trz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
