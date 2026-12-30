import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDrbElongationRate, computeDrbTreatmentMix, computeDrbWashoutWindow, parseStrictFinite } from "../lib/drp-seq-rna-pol-calc";
type Tab = "drb-elongation-rate" | "drb-treatment-mix" | "drb-washout-window";
export function DrpSeqRnaPolDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("drb-elongation-rate");
  const [dist, setDist] = useState("60"); const [tMin, setTMin] = useState("20"); const [ml, setMl] = useState("10"); const [vel, setVel] = useState("3"); const [rel, setRel] = useState("15");
  const rRes = useMemo(() => { const d = parseStrictFinite(dist), t = parseStrictFinite(tMin); return d === null || t === null ? { ok: false as const, error: "Inputs must be finite." } : computeDrbElongationRate({ distanceKb: d, timeMin: t }); }, [dist, tMin]);
  const mRes = useMemo(() => { const v = parseStrictFinite(ml); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeDrbTreatmentMix({ cultureMl: v }); }, [ml]);
  const wRes = useMemo(() => { const v = parseStrictFinite(vel), t = parseStrictFinite(rel); return v === null || t === null ? { ok: false as const, error: "Inputs must be finite." } : computeDrbWashoutWindow({ kbPerMin: v, releaseMin: t }); }, [vel, rel]);
  const active = tab === "drb-elongation-rate" ? rRes : tab === "drb-treatment-mix" ? mRes : wRes;
  return (<Dialog open={open} onClose={onClose} title="DRB-seq Pol II Elongation"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["drb-elongation-rate", "Velocity"], ["drb-treatment-mix", "DRB Mix"], ["drb-washout-window", "Wave"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`drb-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "drb-elongation-rate" && <div className="grid grid-cols-2 gap-2"><input data-testid="drb-dist" value={dist} onChange={(e) => setDist(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={tMin} onChange={(e) => setTMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "drb-treatment-mix" && <input value={ml} onChange={(e) => setMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "drb-washout-window" && <div className="grid grid-cols-2 gap-2"><input value={vel} onChange={(e) => setVel(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={rel} onChange={(e) => setRel(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="drb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="drb-output">{tab === "drb-elongation-rate" && rRes.ok && `v=${rRes.kbPerMin.toFixed(2)} kb/m`}{tab === "drb-treatment-mix" && mRes.ok && `DRB=${mRes.drbUl.toFixed(0)} µL`}{tab === "drb-washout-window" && wRes.ok && `Wave=${wRes.waveFrontKb.toFixed(0)} kb`}</div>{onCreateTable && <Button data-testid="drb-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
