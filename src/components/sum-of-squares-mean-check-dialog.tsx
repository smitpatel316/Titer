import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSsmMean, computeSsmSs, parseStrictFinite } from "../lib/sum-of-squares-mean-check-calc";
type Tab = "ssm-mean" | "ssm-ss";
// Batch 223 hub calculator: every input carries a visible label.
export function SumOfSquaresMeanCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ssm-mean");
  const [sumOfSquares, setSumOfSquares] = useState("120");
  const [degreesOfFreedom, setDegreesOfFreedom] = useState("12");
  const [meanSquare, setMeanSquare] = useState("10");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(sumOfSquares); const v1 = parseStrictFinite(degreesOfFreedom); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSsmMean({ sumOfSquares: v0, degreesOfFreedom: v1 }); }, [sumOfSquares, degreesOfFreedom]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(meanSquare); const v1 = parseStrictFinite(degreesOfFreedom); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSsmSs({ meanSquare: v0, degreesOfFreedom: v1 }); }, [meanSquare, degreesOfFreedom]);
  const active = tab === "ssm-mean" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Sum of Squares Mean"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ssm-mean", "Mean square"], ["ssm-ss", "Sum of squares"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ssm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ssm-mean" && <><label className="flex flex-col gap-1 text-xs text-secondary">Sum of squares<input data-testid="ssm-sumOfSquares" aria-label="Sum of squares" value={sumOfSquares} onChange={(e) => setSumOfSquares(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Degrees of freedom<input data-testid="ssm-degreesOfFreedom" aria-label="Degrees of freedom" value={degreesOfFreedom} onChange={(e) => setDegreesOfFreedom(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ssm-ss" && <><label className="flex flex-col gap-1 text-xs text-secondary">Mean square<input data-testid="ssm-meanSquare" aria-label="Mean square" value={meanSquare} onChange={(e) => setMeanSquare(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Degrees of freedom<input data-testid="ssm-degreesOfFreedom" aria-label="Degrees of freedom" value={degreesOfFreedom} onChange={(e) => setDegreesOfFreedom(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ssm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ssm-output">{tab === "ssm-mean" && r0.ok && `Mean square=${String(Number(r0.meanSquare.toPrecision(6)))}`} {tab === "ssm-ss" && r1.ok && `Sum of squares=${String(Number(r1.sumOfSquares.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ssm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
