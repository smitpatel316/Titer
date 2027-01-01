import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRgwWidth, computeRgwMaximum, parseStrictFinite } from "../lib/range-width-check-calc";
type Tab = "rgw-width" | "rgw-maximum";
// Batch 222 hub calculator: every input carries a visible label.
export function RangeWidthCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rgw-width");
  const [minimum, setMinimum] = useState("2");
  const [maximum, setMaximum] = useState("10");
  const [rangeWidth, setRangewidth] = useState("8");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(minimum); const v1 = parseStrictFinite(maximum); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRgwWidth({ minimum: v0, maximum: v1 }); }, [minimum, maximum]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(minimum); const v1 = parseStrictFinite(rangeWidth); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRgwMaximum({ minimum: v0, rangeWidth: v1 }); }, [minimum, rangeWidth]);
  const active = tab === "rgw-width" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Range Width"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rgw-width", "Width"], ["rgw-maximum", "Maximum"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rgw-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rgw-width" && <><label className="flex flex-col gap-1 text-xs text-secondary">Minimum<input data-testid="rgw-minimum" aria-label="Minimum" value={minimum} onChange={(e) => setMinimum(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Maximum<input data-testid="rgw-maximum" aria-label="Maximum" value={maximum} onChange={(e) => setMaximum(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "rgw-maximum" && <><label className="flex flex-col gap-1 text-xs text-secondary">Minimum<input data-testid="rgw-minimum" aria-label="Minimum" value={minimum} onChange={(e) => setMinimum(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Range width<input data-testid="rgw-rangeWidth" aria-label="Range width" value={rangeWidth} onChange={(e) => setRangewidth(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="rgw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rgw-output">{tab === "rgw-width" && r0.ok && `Range width=${String(Number(r0.rangeWidth.toPrecision(6)))}`} {tab === "rgw-maximum" && r1.ok && `Maximum=${String(Number(r1.maximum.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="rgw-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
