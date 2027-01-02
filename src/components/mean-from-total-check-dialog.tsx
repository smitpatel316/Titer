import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMftMean, computeMftTotal, parseStrictFinite } from "../lib/mean-from-total-check-calc";
type Tab = "mft-mean" | "mft-total";
// Batch 226 hub calculator: every input carries a visible label.
export function MeanFromTotalCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mft-mean");
  const [totalValue, setTotalValue] = useState("240");
  const [sampleCount, setSampleCount] = useState("12");
  const [meanValue, setMeanValue] = useState("20");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalValue); const v1 = parseStrictFinite(sampleCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMftMean({ totalValue: v0, sampleCount: v1 }); }, [totalValue, sampleCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(meanValue); const v1 = parseStrictFinite(sampleCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMftTotal({ meanValue: v0, sampleCount: v1 }); }, [meanValue, sampleCount]);
  const active = tab === "mft-mean" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Mean from Total"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mft-mean", "Mean value"], ["mft-total", "Total value"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mft-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mft-mean" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total value<input data-testid="mft-totalValue" aria-label="Total value" value={totalValue} onChange={(e) => setTotalValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample count (whole count)<input data-testid="mft-sampleCount" aria-label="Sample count (whole count)" value={sampleCount} onChange={(e) => setSampleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "mft-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Mean value<input data-testid="mft-meanValue" aria-label="Mean value" value={meanValue} onChange={(e) => setMeanValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample count (whole count)<input data-testid="mft-sampleCount" aria-label="Sample count (whole count)" value={sampleCount} onChange={(e) => setSampleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="mft-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mft-output">{tab === "mft-mean" && r0.ok && `Mean value=${(Number.isInteger(r0.meanValue) ? String(r0.meanValue) : String(Number(r0.meanValue.toPrecision(6))))}`} {tab === "mft-total" && r1.ok && `Total value=${(Number.isInteger(r1.totalValue) ? String(r1.totalValue) : String(Number(r1.totalValue.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="mft-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
