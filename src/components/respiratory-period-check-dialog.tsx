import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRpePeriod, computeRpeRate, parseStrictFinite } from "../lib/respiratory-period-check-calc";
type Tab = "rpe-period" | "rpe-rate";
// Batch 222 hub calculator: every input carries a visible label.
export function RespiratoryPeriodCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rpe-period");
  const [ratePerMin, setRatepermin] = useState("15");
  const [periodSeconds, setPeriodseconds] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(ratePerMin); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRpePeriod({ ratePerMin: v0 }); }, [ratePerMin]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(periodSeconds); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRpeRate({ periodSeconds: v0 }); }, [periodSeconds]);
  const active = tab === "rpe-period" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Respiratory Period"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rpe-period", "Period"], ["rpe-rate", "Rate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rpe-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rpe-period" && <><label className="flex flex-col gap-1 text-xs text-secondary">Respiratory rate (breaths/min)<input data-testid="rpe-ratePerMin" aria-label="Respiratory rate (breaths/min)" value={ratePerMin} onChange={(e) => setRatepermin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "rpe-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Breath period (s/breath)<input data-testid="rpe-periodSeconds" aria-label="Breath period (s/breath)" value={periodSeconds} onChange={(e) => setPeriodseconds(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="rpe-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rpe-output">{tab === "rpe-period" && r0.ok && `Breath period (s/breath)=${String(Number(r0.periodSeconds.toPrecision(6)))}`} {tab === "rpe-rate" && r1.ok && `Respiratory rate (breaths/min)=${String(Number(r1.ratePerMin.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="rpe-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
