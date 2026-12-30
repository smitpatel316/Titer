import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeF5uBgQc, computeF5uEnrichRatio, computeF5uLabelMix, parseStrictFinite } from "../lib/f5u-seq-calc";
type Tab = "f5u-label-mix" | "f5u-enrich-ratio" | "f5u-bg-qc";
export function F5uSeqDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("f5u-label-mix");
  const [nSamp, setNSamp] = useState("4"); const [ov, setOv] = useState("1.1"); const [ipSig, setIpSig] = useState("64"); const [inpSig, setInpSig] = useState("8"); const [sigPct, setSigPct] = useState("14"); const [bg, setBg] = useState("3");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeF5uLabelMix({ nSamples: v, overage: parseStrictFinite(ov) ?? NaN }); }, [nSamp, ov]);
  const eRes = useMemo(() => { const v = parseStrictFinite(ipSig); return v === null ? { ok: false as const, error: "IP signal must be finite." } : computeF5uEnrichRatio({ ipSignal: v, inputSignal: parseStrictFinite(inpSig) ?? NaN }); }, [ipSig, inpSig]);
  const bRes = useMemo(() => { const v = parseStrictFinite(sigPct); return v === null ? { ok: false as const, error: "Signal % must be finite." } : computeF5uBgQc({ signalPct: v, bgPct: parseStrictFinite(bg) ?? NaN }); }, [sigPct, bg]);
  const active = tab === "f5u-label-mix" ? mRes : tab === "f5u-enrich-ratio" ? eRes : bRes;
  return (<Dialog open={open} onClose={onClose} title="5fU-seq Label Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["f5u-label-mix", "Label Mix"], ["f5u-enrich-ratio", "Enrich"], ["f5u-bg-qc", "BG QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`f5u-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "f5u-label-mix" && <input data-testid="f5u-ov" value={ov} onChange={(e) => setOv(e.target.value)} placeholder="Overage (e.g. 1.1)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "f5u-label-mix" && <input data-testid="f5u-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "f5u-enrich-ratio" && <input data-testid="f5u-inp" value={inpSig} onChange={(e) => setInpSig(e.target.value)} placeholder="Input signal" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "f5u-enrich-ratio" && <input data-testid="f5u-ip" value={ipSig} onChange={(e) => setIpSig(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "f5u-bg-qc" && <input data-testid="f5u-bg" value={bg} onChange={(e) => setBg(e.target.value)} placeholder="Background %" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "f5u-bg-qc" && <input data-testid="f5u-sig" value={sigPct} onChange={(e) => setSigPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="f5u-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="f5u-output">{tab === "f5u-label-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "f5u-enrich-ratio" && eRes.ok && `FC=${eRes.foldEnrich.toFixed(2)}x`}{tab === "f5u-bg-qc" && bRes.ok && `Net=${bRes.netPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="f5u-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
