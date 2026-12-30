import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDhsDigestMix, computeDhsLadderQc, computeDhsSpotPct, parseStrictFinite } from "../lib/dnase-hs-peak-qc-calc";
type Tab = "dhs-digest-mix" | "dhs-spot-pct" | "dhs-ladder-qc";
export function DnaseHsPeakQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dhs-digest-mix");
  const [nSamp, setNSamp] = useState("4"); const [hs, setHs] = useState("42"); const [bp, setBp] = useState("180");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeDhsDigestMix({ nSamples: v }); }, [nSamp]);
  const sRes = useMemo(() => { const v = parseStrictFinite(hs); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeDhsSpotPct({ hotspotReads: v }); }, [hs]);
  const qRes = useMemo(() => { const v = parseStrictFinite(bp); return v === null ? { ok: false as const, error: "Peak bp must be finite." } : computeDhsLadderQc({ peakBp: v }); }, [bp]);
  const active = tab === "dhs-digest-mix" ? mRes : tab === "dhs-spot-pct" ? sRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="DNase-seq SPOT QC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dhs-digest-mix", "Digest Mix"], ["dhs-spot-pct", "SPOT %"], ["dhs-ladder-qc", "Ladder QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dhs-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dhs-digest-mix" && <input data-testid="dhs-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "dhs-spot-pct" && <input data-testid="dhs-hs" value={hs} onChange={(e) => setHs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "dhs-ladder-qc" && <input data-testid="dhs-bp" value={bp} onChange={(e) => setBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="dhs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dhs-output">{tab === "dhs-digest-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dhs-spot-pct" && sRes.ok && `SPOT=${sRes.spotPct.toFixed(2)}%`}{tab === "dhs-ladder-qc" && qRes.ok && `Peak=${qRes.peakBp.toFixed(0)}bp`}</div>{onCreateTable && <Button data-testid="dhs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
