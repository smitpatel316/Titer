import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCfcCount, computeCfcTotal, parseStrictFinite } from "../lib/culture-flask-count-check-calc";
type Tab = "cfc-count" | "cfc-total";
// Batch 226 hub calculator: every input carries a visible label.
export function CultureFlaskCountCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cfc-count");
  const [totalMediaMl, setTotalMediaMl] = useState("2000");
  const [mediaPerFlaskMl, setMediaPerFlaskMl] = useState("500");
  const [flaskCount, setFlaskCount] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalMediaMl); const v1 = parseStrictFinite(mediaPerFlaskMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCfcCount({ totalMediaMl: v0, mediaPerFlaskMl: v1 }); }, [totalMediaMl, mediaPerFlaskMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(flaskCount); const v1 = parseStrictFinite(mediaPerFlaskMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCfcTotal({ flaskCount: v0, mediaPerFlaskMl: v1 }); }, [flaskCount, mediaPerFlaskMl]);
  const active = tab === "cfc-count" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Culture Flask Count"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cfc-count", "Flask count"], ["cfc-total", "Total media volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cfc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cfc-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total media volume (mL)<input data-testid="cfc-totalMediaMl" aria-label="Total media volume (mL)" value={totalMediaMl} onChange={(e) => setTotalMediaMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Media volume per flask (mL)<input data-testid="cfc-mediaPerFlaskMl" aria-label="Media volume per flask (mL)" value={mediaPerFlaskMl} onChange={(e) => setMediaPerFlaskMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cfc-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Flask count<input data-testid="cfc-flaskCount" aria-label="Flask count" value={flaskCount} onChange={(e) => setFlaskCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Media volume per flask (mL)<input data-testid="cfc-mediaPerFlaskMl" aria-label="Media volume per flask (mL)" value={mediaPerFlaskMl} onChange={(e) => setMediaPerFlaskMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cfc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cfc-output">{tab === "cfc-count" && r0.ok && `Flask count=${String(r0.flaskCount)}`} {tab === "cfc-total" && r1.ok && `Total media volume (mL)=${(Number.isInteger(r1.totalMediaMl) ? String(r1.totalMediaMl) : String(Number(r1.totalMediaMl.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="cfc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
