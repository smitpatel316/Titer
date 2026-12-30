import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCntFripPct, computeCntSpikeScale, computeCntTagMix, parseStrictFinite } from "../lib/cutntag-peak-qc-calc";
type Tab = "cnt-tag-mix" | "cnt-frip-pct" | "cnt-spike-scale";
export function CutntagPeakQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cnt-tag-mix");
  const [nSamp, setNSamp] = useState("4"); const [pk, setPk] = useState("32"); const [sp, setSp] = useState("5000");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeCntTagMix({ nSamples: v }); }, [nSamp]);
  const fRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeCntFripPct({ peakReads: v }); }, [pk]);
  const sRes = useMemo(() => { const v = parseStrictFinite(sp); return v === null ? { ok: false as const, error: "Spike reads must be finite." } : computeCntSpikeScale({ spikeReads: v }); }, [sp]);
  const active = tab === "cnt-tag-mix" ? mRes : tab === "cnt-frip-pct" ? fRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="CUT&Tag Peak QC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cnt-tag-mix", "pA-Tn5 Mix"], ["cnt-frip-pct", "FRiP %"], ["cnt-spike-scale", "Spike Scale"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cnt-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cnt-tag-mix" && <input data-testid="cnt-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "cnt-frip-pct" && <input data-testid="cnt-pk" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "cnt-spike-scale" && <input data-testid="cnt-sp" value={sp} onChange={(e) => setSp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="cnt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cnt-output">{tab === "cnt-tag-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "cnt-frip-pct" && fRes.ok && `FRiP=${fRes.fripPct.toFixed(2)}%`}{tab === "cnt-spike-scale" && sRes.ok && `Scale=${sRes.scaleFactor.toFixed(4)}`}</div>{onCreateTable && <Button data-testid="cnt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
