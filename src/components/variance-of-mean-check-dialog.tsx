import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVomVarianceMean, computeVomVariance, parseStrictFinite } from "../lib/variance-of-mean-check-calc";
type Tab = "vom-variance-mean" | "vom-variance";
// Batch 225 hub calculator: every input carries a visible label.
export function VarianceOfMeanCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("vom-variance-mean");
  const [variance, setVariance] = useState("36");
  const [sampleSize, setSampleSize] = useState("9");
  const [varianceOfMean, setVarianceOfMean] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(variance); const v1 = parseStrictFinite(sampleSize); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVomVarianceMean({ variance: v0, sampleSize: v1 }); }, [variance, sampleSize]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(varianceOfMean); const v1 = parseStrictFinite(sampleSize); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVomVariance({ varianceOfMean: v0, sampleSize: v1 }); }, [varianceOfMean, sampleSize]);
  const active = tab === "vom-variance-mean" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Variance of the Mean"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["vom-variance-mean", "Variance of the mean"], ["vom-variance", "Variance"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`vom-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "vom-variance-mean" && <><label className="flex flex-col gap-1 text-xs text-secondary">Variance<input data-testid="vom-variance" aria-label="Variance" value={variance} onChange={(e) => setVariance(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample size<input data-testid="vom-sampleSize" aria-label="Sample size" value={sampleSize} onChange={(e) => setSampleSize(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "vom-variance" && <><label className="flex flex-col gap-1 text-xs text-secondary">Variance of the mean<input data-testid="vom-varianceOfMean" aria-label="Variance of the mean" value={varianceOfMean} onChange={(e) => setVarianceOfMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample size<input data-testid="vom-sampleSize" aria-label="Sample size" value={sampleSize} onChange={(e) => setSampleSize(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="vom-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vom-output">{tab === "vom-variance-mean" && r0.ok && `Variance of the mean=${String(Number(r0.varianceOfMean.toPrecision(6)))}`} {tab === "vom-variance" && r1.ok && `Variance=${String(Number(r1.variance.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="vom-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
