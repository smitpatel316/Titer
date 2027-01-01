import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMidValue, computeMidMaximum, parseStrictFinite } from "../lib/midrange-check-calc";
type Tab = "mid-value" | "mid-maximum";
// Batch 222 hub calculator: every input carries a visible label.
export function MidrangeCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mid-value");
  const [minimum, setMinimum] = useState("2");
  const [maximum, setMaximum] = useState("10");
  const [midrange, setMidrange] = useState("6");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(minimum); const v1 = parseStrictFinite(maximum); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMidValue({ minimum: v0, maximum: v1 }); }, [minimum, maximum]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(midrange); const v1 = parseStrictFinite(minimum); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMidMaximum({ midrange: v0, minimum: v1 }); }, [midrange, minimum]);
  const active = tab === "mid-value" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Midrange"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mid-value", "Midrange"], ["mid-maximum", "Maximum"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mid-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mid-value" && <><label className="flex flex-col gap-1 text-xs text-secondary">Minimum<input data-testid="mid-minimum" aria-label="Minimum" value={minimum} onChange={(e) => setMinimum(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Maximum<input data-testid="mid-maximum" aria-label="Maximum" value={maximum} onChange={(e) => setMaximum(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "mid-maximum" && <><label className="flex flex-col gap-1 text-xs text-secondary">Midrange<input data-testid="mid-midrange" aria-label="Midrange" value={midrange} onChange={(e) => setMidrange(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minimum<input data-testid="mid-minimum" aria-label="Minimum" value={minimum} onChange={(e) => setMinimum(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="mid-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mid-output">{tab === "mid-value" && r0.ok && `Midrange=${String(Number(r0.midrange.toPrecision(6)))}`} {tab === "mid-maximum" && r1.ok && `Maximum=${String(Number(r1.maximum.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="mid-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
