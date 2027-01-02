import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCiwWidth, computeCiwUpper, parseStrictFinite } from "../lib/confidence-interval-width-check-calc";
type Tab = "ciw-width" | "ciw-upper";
// Batch 226 hub calculator: every input carries a visible label.
export function ConfidenceIntervalWidthCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ciw-width");
  const [upperBound, setUpperBound] = useState("12");
  const [lowerBound, setLowerBound] = useState("7");
  const [intervalWidth, setIntervalWidth] = useState("5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(upperBound); const v1 = parseStrictFinite(lowerBound); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCiwWidth({ upperBound: v0, lowerBound: v1 }); }, [upperBound, lowerBound]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(lowerBound); const v1 = parseStrictFinite(intervalWidth); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCiwUpper({ lowerBound: v0, intervalWidth: v1 }); }, [lowerBound, intervalWidth]);
  const active = tab === "ciw-width" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Confidence Interval Width"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ciw-width", "Interval width"], ["ciw-upper", "Upper bound"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ciw-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ciw-width" && <><label className="flex flex-col gap-1 text-xs text-secondary">Upper bound<input data-testid="ciw-upperBound" aria-label="Upper bound" value={upperBound} onChange={(e) => setUpperBound(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Lower bound<input data-testid="ciw-lowerBound" aria-label="Lower bound" value={lowerBound} onChange={(e) => setLowerBound(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ciw-upper" && <><label className="flex flex-col gap-1 text-xs text-secondary">Lower bound<input data-testid="ciw-lowerBound" aria-label="Lower bound" value={lowerBound} onChange={(e) => setLowerBound(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Interval width<input data-testid="ciw-intervalWidth" aria-label="Interval width" value={intervalWidth} onChange={(e) => setIntervalWidth(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ciw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ciw-output">{tab === "ciw-width" && r0.ok && `Interval width=${(Number.isInteger(r0.intervalWidth) ? String(r0.intervalWidth) : String(Number(r0.intervalWidth.toPrecision(6))))}`} {tab === "ciw-upper" && r1.ok && `Upper bound=${(Number.isInteger(r1.upperBound) ? String(r1.upperBound) : String(Number(r1.upperBound.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="ciw-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
