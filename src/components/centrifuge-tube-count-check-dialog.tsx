import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCtcCount, computeCtcTotal, parseStrictFinite } from "../lib/centrifuge-tube-count-check-calc";
type Tab = "ctc-count" | "ctc-total";
// Batch 227 hub calculator: every input carries a visible label.
export function CentrifugeTubeCountCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ctc-count");
  const [totalSampleMl, setTotalSampleMl] = useState("300");
  const [volumePerTubeMl, setVolumePerTubeMl] = useState("50");
  const [tubeCount, setTubeCount] = useState("6");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalSampleMl); const v1 = parseStrictFinite(volumePerTubeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCtcCount({ totalSampleMl: v0, volumePerTubeMl: v1 }); }, [totalSampleMl, volumePerTubeMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(tubeCount); const v1 = parseStrictFinite(volumePerTubeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCtcTotal({ tubeCount: v0, volumePerTubeMl: v1 }); }, [tubeCount, volumePerTubeMl]);
  const active = tab === "ctc-count" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Centrifuge Tube Count"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ctc-count", "Tube count"], ["ctc-total", "Total sample volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ctc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ctc-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total sample volume (mL)<input data-testid="ctc-totalSampleMl" aria-label="Total sample volume (mL)" value={totalSampleMl} onChange={(e) => setTotalSampleMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume per tube (mL)<input data-testid="ctc-volumePerTubeMl" aria-label="Volume per tube (mL)" value={volumePerTubeMl} onChange={(e) => setVolumePerTubeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ctc-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Tube count<input data-testid="ctc-tubeCount" aria-label="Tube count" value={tubeCount} onChange={(e) => setTubeCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume per tube (mL)<input data-testid="ctc-volumePerTubeMl" aria-label="Volume per tube (mL)" value={volumePerTubeMl} onChange={(e) => setVolumePerTubeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ctc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ctc-output">{tab === "ctc-count" && r0.ok && `Tube count=${String(r0.tubeCount)}`} {tab === "ctc-total" && r1.ok && `Total sample volume (mL)=${String(Number(r1.totalSampleMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ctc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
