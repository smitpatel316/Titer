import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGwvTotal, computeGwvPerWell, parseStrictFinite } from "../lib/gel-well-volume-check-calc";
type Tab = "gwv-total" | "gwv-per-well";
// Batch 223 hub calculator: every input carries a visible label.
export function GelWellVolumeCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gwv-total");
  const [wellCount, setWellCount] = useState("12");
  const [volumePerWellUl, setVolumePerWellUl] = useState("20");
  const [totalVolumeUl, setTotalVolumeUl] = useState("240");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(wellCount); const v1 = parseStrictFinite(volumePerWellUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGwvTotal({ wellCount: v0, volumePerWellUl: v1 }); }, [wellCount, volumePerWellUl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalVolumeUl); const v1 = parseStrictFinite(wellCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGwvPerWell({ totalVolumeUl: v0, wellCount: v1 }); }, [totalVolumeUl, wellCount]);
  const active = tab === "gwv-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Gel Well Volume"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gwv-total", "Total volume (uL)"], ["gwv-per-well", "Volume per well (uL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gwv-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gwv-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Well count<input data-testid="gwv-wellCount" aria-label="Well count" value={wellCount} onChange={(e) => setWellCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume per well (uL)<input data-testid="gwv-volumePerWellUl" aria-label="Volume per well (uL)" value={volumePerWellUl} onChange={(e) => setVolumePerWellUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "gwv-per-well" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total volume (uL)<input data-testid="gwv-totalVolumeUl" aria-label="Total volume (uL)" value={totalVolumeUl} onChange={(e) => setTotalVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Well count<input data-testid="gwv-wellCount" aria-label="Well count" value={wellCount} onChange={(e) => setWellCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="gwv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gwv-output">{tab === "gwv-total" && r0.ok && `Total volume (uL)=${String(Number(r0.totalVolumeUl.toPrecision(6)))}`} {tab === "gwv-per-well" && r1.ok && `Volume per well (uL)=${String(Number(r1.volumePerWellUl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="gwv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
