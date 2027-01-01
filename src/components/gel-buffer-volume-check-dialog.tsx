import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGbvTotal, computeGbvGels, parseStrictFinite } from "../lib/gel-buffer-volume-check-calc";
type Tab = "gbv-total" | "gbv-gels";
// Batch 225 hub calculator: every input carries a visible label.
export function GelBufferVolumeCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gbv-total");
  const [bufferPerGelMl, setBufferPerGelMl] = useState("500");
  const [gelCount, setGelCount] = useState("4");
  const [totalBufferMl, setTotalBufferMl] = useState("2000");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(bufferPerGelMl); const v1 = parseStrictFinite(gelCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGbvTotal({ bufferPerGelMl: v0, gelCount: v1 }); }, [bufferPerGelMl, gelCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalBufferMl); const v1 = parseStrictFinite(bufferPerGelMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGbvGels({ totalBufferMl: v0, bufferPerGelMl: v1 }); }, [totalBufferMl, bufferPerGelMl]);
  const active = tab === "gbv-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Gel Buffer Volume"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gbv-total", "Total buffer volume (mL)"], ["gbv-gels", "Gel count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gbv-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gbv-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Buffer per gel (mL)<input data-testid="gbv-bufferPerGelMl" aria-label="Buffer per gel (mL)" value={bufferPerGelMl} onChange={(e) => setBufferPerGelMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Gel count<input data-testid="gbv-gelCount" aria-label="Gel count" value={gelCount} onChange={(e) => setGelCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "gbv-gels" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total buffer volume (mL)<input data-testid="gbv-totalBufferMl" aria-label="Total buffer volume (mL)" value={totalBufferMl} onChange={(e) => setTotalBufferMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Buffer per gel (mL)<input data-testid="gbv-bufferPerGelMl" aria-label="Buffer per gel (mL)" value={bufferPerGelMl} onChange={(e) => setBufferPerGelMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="gbv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gbv-output">{tab === "gbv-total" && r0.ok && `Total buffer volume (mL)=${String(Number(r0.totalBufferMl.toPrecision(6)))}`} {tab === "gbv-gels" && r1.ok && `Gel count=${String(Number(r1.gelCount.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="gbv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
