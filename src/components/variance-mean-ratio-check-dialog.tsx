import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVmrRatio, computeVmrVariance, parseStrictFinite } from "../lib/variance-mean-ratio-check-calc";
type Tab = "vmr-ratio" | "vmr-variance";
// Batch 224 hub calculator: every input carries a visible label.
export function VarianceMeanRatioCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("vmr-ratio");
  const [variance, setVariance] = useState("30");
  const [mean, setMean] = useState("10");
  const [ratio, setRatio] = useState("3");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(variance); const v1 = parseStrictFinite(mean); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVmrRatio({ variance: v0, mean: v1 }); }, [variance, mean]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ratio); const v1 = parseStrictFinite(mean); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVmrVariance({ ratio: v0, mean: v1 }); }, [ratio, mean]);
  const active = tab === "vmr-ratio" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Variance / Mean Ratio"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["vmr-ratio", "Variance/mean ratio"], ["vmr-variance", "Variance"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`vmr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "vmr-ratio" && <><label className="flex flex-col gap-1 text-xs text-secondary">Variance<input data-testid="vmr-variance" aria-label="Variance" value={variance} onChange={(e) => setVariance(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Mean<input data-testid="vmr-mean" aria-label="Mean" value={mean} onChange={(e) => setMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "vmr-variance" && <><label className="flex flex-col gap-1 text-xs text-secondary">Variance/mean ratio<input data-testid="vmr-ratio" aria-label="Variance/mean ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Mean<input data-testid="vmr-mean" aria-label="Mean" value={mean} onChange={(e) => setMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="vmr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vmr-output">{tab === "vmr-ratio" && r0.ok && `Variance/mean ratio=${String(Number(r0.ratio.toPrecision(6)))}`} {tab === "vmr-variance" && r1.ok && `Variance=${String(Number(r1.variance.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="vmr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
