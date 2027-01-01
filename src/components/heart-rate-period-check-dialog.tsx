import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHrpPeriod, computeHrpRate, parseStrictFinite } from "../lib/heart-rate-period-check-calc";
type Tab = "hrp-period" | "hrp-rate";
// Batch 223 hub calculator: every input carries a visible label.
export function HeartRatePeriodCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hrp-period");
  const [heartRateBpm, setHeartRateBpm] = useState("60");
  const [periodSeconds, setPeriodSeconds] = useState("1");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(heartRateBpm); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHrpPeriod({ heartRateBpm: v0 }); }, [heartRateBpm]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(periodSeconds); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHrpRate({ periodSeconds: v0 }); }, [periodSeconds]);
  const active = tab === "hrp-period" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Heart Rate Period"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hrp-period", "Period (seconds/beat)"], ["hrp-rate", "Heart rate (bpm)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hrp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hrp-period" && <><label className="flex flex-col gap-1 text-xs text-secondary">Heart rate (bpm)<input data-testid="hrp-heartRateBpm" aria-label="Heart rate (bpm)" value={heartRateBpm} onChange={(e) => setHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "hrp-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Period (seconds/beat)<input data-testid="hrp-periodSeconds" aria-label="Period (seconds/beat)" value={periodSeconds} onChange={(e) => setPeriodSeconds(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="hrp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hrp-output">{tab === "hrp-period" && r0.ok && `Period (seconds/beat)=${String(Number(r0.periodSeconds.toPrecision(6)))}`} {tab === "hrp-rate" && r1.ok && `Heart rate (bpm)=${String(Number(r1.heartRateBpm.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="hrp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
