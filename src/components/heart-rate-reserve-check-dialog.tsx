import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHrrReserve, computeHrrMaximum, parseStrictFinite } from "../lib/heart-rate-reserve-check-calc";
type Tab = "hrr-reserve" | "hrr-maximum";
// Batch 225 hub calculator: every input carries a visible label.
export function HeartRateReserveCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hrr-reserve");
  const [maxHeartRateBpm, setMaxHeartRateBpm] = useState("180");
  const [restingHeartRateBpm, setRestingHeartRateBpm] = useState("60");
  const [heartRateReserveBpm, setHeartRateReserveBpm] = useState("120");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(maxHeartRateBpm); const v1 = parseStrictFinite(restingHeartRateBpm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHrrReserve({ maxHeartRateBpm: v0, restingHeartRateBpm: v1 }); }, [maxHeartRateBpm, restingHeartRateBpm]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(restingHeartRateBpm); const v1 = parseStrictFinite(heartRateReserveBpm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHrrMaximum({ restingHeartRateBpm: v0, heartRateReserveBpm: v1 }); }, [restingHeartRateBpm, heartRateReserveBpm]);
  const active = tab === "hrr-reserve" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Heart Rate Reserve"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hrr-reserve", "Heart rate reserve (bpm)"], ["hrr-maximum", "Maximum heart rate (bpm)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hrr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hrr-reserve" && <><label className="flex flex-col gap-1 text-xs text-secondary">Maximum heart rate (bpm)<input data-testid="hrr-maxHeartRateBpm" aria-label="Maximum heart rate (bpm)" value={maxHeartRateBpm} onChange={(e) => setMaxHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Resting heart rate (bpm)<input data-testid="hrr-restingHeartRateBpm" aria-label="Resting heart rate (bpm)" value={restingHeartRateBpm} onChange={(e) => setRestingHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "hrr-maximum" && <><label className="flex flex-col gap-1 text-xs text-secondary">Resting heart rate (bpm)<input data-testid="hrr-restingHeartRateBpm" aria-label="Resting heart rate (bpm)" value={restingHeartRateBpm} onChange={(e) => setRestingHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Heart rate reserve (bpm)<input data-testid="hrr-heartRateReserveBpm" aria-label="Heart rate reserve (bpm)" value={heartRateReserveBpm} onChange={(e) => setHeartRateReserveBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="hrr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hrr-output">{tab === "hrr-reserve" && r0.ok && `Heart rate reserve (bpm)=${String(Number(r0.heartRateReserveBpm.toPrecision(6)))}`} {tab === "hrr-maximum" && r1.ok && `Maximum heart rate (bpm)=${String(Number(r1.maxHeartRateBpm.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="hrr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
