import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRfeRange, computeRfeMaximum, parseStrictFinite } from "../lib/range-from-extremes-check-calc";
type Tab = "rfe-range" | "rfe-maximum";
// Batch 227 hub calculator: every input carries a visible label.
export function RangeFromExtremesCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rfe-range");
  const [maximumValue, setMaximumValue] = useState("20");
  const [minimumValue, setMinimumValue] = useState("5");
  const [rangeValue, setRangeValue] = useState("15");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(maximumValue); const v1 = parseStrictFinite(minimumValue); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRfeRange({ maximumValue: v0, minimumValue: v1 }); }, [maximumValue, minimumValue]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(minimumValue); const v1 = parseStrictFinite(rangeValue); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRfeMaximum({ minimumValue: v0, rangeValue: v1 }); }, [minimumValue, rangeValue]);
  const active = tab === "rfe-range" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Range from Extremes"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rfe-range", "Range"], ["rfe-maximum", "Maximum value"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rfe-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rfe-range" && <><label className="flex flex-col gap-1 text-xs text-secondary">Maximum value<input data-testid="rfe-maximumValue" aria-label="Maximum value" value={maximumValue} onChange={(e) => setMaximumValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minimum value<input data-testid="rfe-minimumValue" aria-label="Minimum value" value={minimumValue} onChange={(e) => setMinimumValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "rfe-maximum" && <><label className="flex flex-col gap-1 text-xs text-secondary">Minimum value<input data-testid="rfe-minimumValue" aria-label="Minimum value" value={minimumValue} onChange={(e) => setMinimumValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Range<input data-testid="rfe-rangeValue" aria-label="Range" value={rangeValue} onChange={(e) => setRangeValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="rfe-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rfe-output">{tab === "rfe-range" && r0.ok && `Range=${String(Number(r0.rangeValue.toPrecision(6)))}`} {tab === "rfe-maximum" && r1.ok && `Maximum value=${String(Number(r1.maximumValue.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="rfe-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
