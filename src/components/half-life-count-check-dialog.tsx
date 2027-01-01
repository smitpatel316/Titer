import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHlcCount, computeHlcElapsed, parseStrictFinite } from "../lib/half-life-count-check-calc";
type Tab = "hlc-count" | "hlc-elapsed";
// Batch 225 hub calculator: every input carries a visible label.
export function HalfLifeCountCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hlc-count");
  const [elapsedHours, setElapsedHours] = useState("24");
  const [halfLifeHours, setHalfLifeHours] = useState("6");
  const [halfLifeCount, setHalfLifeCount] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(elapsedHours); const v1 = parseStrictFinite(halfLifeHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHlcCount({ elapsedHours: v0, halfLifeHours: v1 }); }, [elapsedHours, halfLifeHours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(halfLifeCount); const v1 = parseStrictFinite(halfLifeHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHlcElapsed({ halfLifeCount: v0, halfLifeHours: v1 }); }, [halfLifeCount, halfLifeHours]);
  const active = tab === "hlc-count" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Half-Life Count"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hlc-count", "Elapsed half-lives"], ["hlc-elapsed", "Elapsed time (hours)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hlc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hlc-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Elapsed time (hours)<input data-testid="hlc-elapsedHours" aria-label="Elapsed time (hours)" value={elapsedHours} onChange={(e) => setElapsedHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Half-life (hours)<input data-testid="hlc-halfLifeHours" aria-label="Half-life (hours)" value={halfLifeHours} onChange={(e) => setHalfLifeHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "hlc-elapsed" && <><label className="flex flex-col gap-1 text-xs text-secondary">Elapsed half-lives<input data-testid="hlc-halfLifeCount" aria-label="Elapsed half-lives" value={halfLifeCount} onChange={(e) => setHalfLifeCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Half-life (hours)<input data-testid="hlc-halfLifeHours" aria-label="Half-life (hours)" value={halfLifeHours} onChange={(e) => setHalfLifeHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="hlc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hlc-output">{tab === "hlc-count" && r0.ok && `Elapsed half-lives=${String(Number(r0.halfLifeCount.toPrecision(6)))}`} {tab === "hlc-elapsed" && r1.ok && `Elapsed time (hours)=${String(Number(r1.elapsedHours.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="hlc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
