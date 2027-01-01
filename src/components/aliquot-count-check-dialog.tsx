import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAlqCount, computeAlqTotal, parseStrictFinite } from "../lib/aliquot-count-check-calc";
type Tab = "alq-count" | "alq-total";
// Batch 225 hub calculator: every input carries a visible label.
export function AliquotCountCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("alq-count");
  const [totalVolumeUl, setTotalVolumeUl] = useState("1000");
  const [aliquotVolumeUl, setAliquotVolumeUl] = useState("50");
  const [aliquotCount, setAliquotCount] = useState("20");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalVolumeUl); const v1 = parseStrictFinite(aliquotVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAlqCount({ totalVolumeUl: v0, aliquotVolumeUl: v1 }); }, [totalVolumeUl, aliquotVolumeUl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(aliquotCount); const v1 = parseStrictFinite(aliquotVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAlqTotal({ aliquotCount: v0, aliquotVolumeUl: v1 }); }, [aliquotCount, aliquotVolumeUl]);
  const active = tab === "alq-count" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Aliquot Count"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["alq-count", "Aliquot count"], ["alq-total", "Total volume (uL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`alq-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "alq-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total volume (uL)<input data-testid="alq-totalVolumeUl" aria-label="Total volume (uL)" value={totalVolumeUl} onChange={(e) => setTotalVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume per aliquot (uL)<input data-testid="alq-aliquotVolumeUl" aria-label="Volume per aliquot (uL)" value={aliquotVolumeUl} onChange={(e) => setAliquotVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "alq-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Aliquot count<input data-testid="alq-aliquotCount" aria-label="Aliquot count" value={aliquotCount} onChange={(e) => setAliquotCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume per aliquot (uL)<input data-testid="alq-aliquotVolumeUl" aria-label="Volume per aliquot (uL)" value={aliquotVolumeUl} onChange={(e) => setAliquotVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="alq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="alq-output">{tab === "alq-count" && r0.ok && `Aliquot count=${String(Number(r0.aliquotCount.toPrecision(6)))}`} {tab === "alq-total" && r1.ok && `Total volume (uL)=${String(Number(r1.totalVolumeUl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="alq-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
