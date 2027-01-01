import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFrvRatio, computeFrvVariance, parseStrictFinite } from "../lib/f-ratio-variances-check-calc";
type Tab = "frv-ratio" | "frv-variance";
// Batch 224 hub calculator: every input carries a visible label.
export function FRatioVariancesCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("frv-ratio");
  const [firstVariance, setFirstVariance] = useState("18");
  const [secondVariance, setSecondVariance] = useState("9");
  const [ratio, setRatio] = useState("2");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(firstVariance); const v1 = parseStrictFinite(secondVariance); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFrvRatio({ firstVariance: v0, secondVariance: v1 }); }, [firstVariance, secondVariance]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ratio); const v1 = parseStrictFinite(secondVariance); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFrvVariance({ ratio: v0, secondVariance: v1 }); }, [ratio, secondVariance]);
  const active = tab === "frv-ratio" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="F Ratio of Variances"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["frv-ratio", "F ratio"], ["frv-variance", "First variance"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`frv-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "frv-ratio" && <><label className="flex flex-col gap-1 text-xs text-secondary">First variance<input data-testid="frv-firstVariance" aria-label="First variance" value={firstVariance} onChange={(e) => setFirstVariance(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Second variance<input data-testid="frv-secondVariance" aria-label="Second variance" value={secondVariance} onChange={(e) => setSecondVariance(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "frv-variance" && <><label className="flex flex-col gap-1 text-xs text-secondary">F ratio<input data-testid="frv-ratio" aria-label="F ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Second variance<input data-testid="frv-secondVariance" aria-label="Second variance" value={secondVariance} onChange={(e) => setSecondVariance(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="frv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="frv-output">{tab === "frv-ratio" && r0.ok && `F ratio=${String(Number(r0.ratio.toPrecision(6)))}`} {tab === "frv-variance" && r1.ok && `First variance=${String(Number(r1.firstVariance.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="frv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
