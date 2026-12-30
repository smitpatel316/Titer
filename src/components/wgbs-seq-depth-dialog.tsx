import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWgbsDupEff, computeWgbsLambdaQc, computeWgbsReadsNeeded, parseStrictFinite } from "../lib/wgbs-seq-depth-calc";
type Tab = "wgbs-reads-needed" | "wgbs-dup-eff" | "wgbs-lambda-qc";
export function WgbsSeqDepthDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("wgbs-reads-needed");
  const [cov, setCov] = useState("30"); const [dup, setDup] = useState("20"); const [qc, setQc] = useState("99.5");
  const rRes = useMemo(() => { const v = parseStrictFinite(cov); return v === null ? { ok: false as const, error: "Coverage must be finite." } : computeWgbsReadsNeeded({ targetCov: v }); }, [cov]);
  const dRes = useMemo(() => { const a = parseStrictFinite(cov), b = parseStrictFinite(dup); return a === null || b === null ? { ok: false as const, error: "Inputs must be finite." } : computeWgbsDupEff({ rawCov: a, dupRatePct: b }); }, [cov, dup]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qc); return v === null ? { ok: false as const, error: "Conversion % must be finite." } : computeWgbsLambdaQc({ unmethConvertedPct: v }); }, [qc]);
  const active = tab === "wgbs-reads-needed" ? rRes : tab === "wgbs-dup-eff" ? dRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="WGBS Depth & QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["wgbs-reads-needed", "Reads"], ["wgbs-dup-eff", "Dedup"], ["wgbs-lambda-qc", "Lambda"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`wgbs-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "wgbs-reads-needed" && <input data-testid="wgbs-cov" value={cov} onChange={(e) => setCov(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "wgbs-dup-eff" && <div className="grid grid-cols-2 gap-2"><input value={cov} onChange={(e) => setCov(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={dup} onChange={(e) => setDup(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "wgbs-lambda-qc" && <input data-testid="wgbs-qc" value={qc} onChange={(e) => setQc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="wgbs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wgbs-output">{tab === "wgbs-reads-needed" && rRes.ok && `Pairs=${rRes.readPairsM.toFixed(0)} M`}{tab === "wgbs-dup-eff" && dRes.ok && `EffCov=${dRes.effCov.toFixed(1)}x`}{tab === "wgbs-lambda-qc" && qRes.ok && `QC=${qRes.pass ? "PASS" : "FAIL"}`}</div>{onCreateTable && <Button data-testid="wgbs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
