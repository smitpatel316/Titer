import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeExoBgQc, computeExoDigestMix, computeExoPeakRatio, parseStrictFinite } from "../lib/chip-exo-peak-calc";
type Tab = "exo-digest-mix" | "exo-peak-ratio" | "exo-bg-qc";
export function ChipExoPeakDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("exo-digest-mix");
  const [nSamp, setNSamp] = useState("4"); const [pk, setPk] = useState("120"); const [fr, setFr] = useState("12"); const [ov, setOv] = useState("1.1"); const [bg, setBg] = useState("12");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeExoDigestMix({ nSamples: v, overage: parseStrictFinite(ov) ?? Number.NaN }); }, [nSamp, ov]);
  const pRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Peak reads must be finite." } : computeExoPeakRatio({ peakReads: v, bgReads: parseStrictFinite(bg) ?? Number.NaN }); }, [pk, bg]);
  const qRes = useMemo(() => { const v = parseStrictFinite(fr); return v === null ? { ok: false as const, error: "FRiP % must be finite." } : computeExoBgQc({ fripPct: v }); }, [fr]);
  const active = tab === "exo-digest-mix" ? mRes : tab === "exo-peak-ratio" ? pRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="ChIP-exo Peak QC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["exo-digest-mix", "λ-Exo Mix"], ["exo-peak-ratio", "Peak Ratio"], ["exo-bg-qc", "FRiP QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`exo-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "exo-digest-mix" && <><input data-testid="exo-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="exo-ov" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "exo-peak-ratio" && <><input data-testid="exo-pk" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="exo-bg" value={bg} onChange={(e) => setBg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "exo-bg-qc" && <input data-testid="exo-fr" value={fr} onChange={(e) => setFr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="exo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="exo-output">{tab === "exo-digest-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "exo-peak-ratio" && pRes.ok && `SN=${pRes.snRatio.toFixed(2)}x`}{tab === "exo-bg-qc" && qRes.ok && `FRiP=${qRes.fripPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="exo-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
