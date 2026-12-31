import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIfrRate, computeIfrDuration, parseStrictFinite } from "../lib/infusion-rate-mlhr-check-calc";
type Tab = "ifr-rate" | "ifr-duration";
// Batch 220 hub calculator: every input carries a visible label.
export function InfusionRateMlhrCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ifr-rate");
  const [volumeMl, setVolumeMl] = useState("500");
  const [durationHours, setDurationHours] = useState("4");
  const [rateMlPerHour, setRateMlPerHour] = useState("125");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(volumeMl); const v1 = parseStrictFinite(durationHours); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIfrRate({ volumeMl: v0, durationHours: v1 }); }, [volumeMl, durationHours]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(volumeMl); const v1 = parseStrictFinite(rateMlPerHour); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIfrDuration({ volumeMl: v0, rateMlPerHour: v1 }); }, [volumeMl, rateMlPerHour]);
  const active = tab === "ifr-rate" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Infusion Rate (mL/h)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "ifr-rate", "Rate"], ["ifr-duration", "Duration"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ifr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ifr-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Volume (mL)<input data-testid="ifr-volumeMl" aria-label="Volume (mL)" value={volumeMl} onChange={(e) => setVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Duration (h)<input data-testid="ifr-durationHours" aria-label="Duration (h)" value={durationHours} onChange={(e) => setDurationHours(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ifr-duration" && <><label className="flex flex-col gap-1 text-xs text-secondary">Volume (mL)<input data-testid="ifr-volumeMl" aria-label="Volume (mL)" value={volumeMl} onChange={(e) => setVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Rate (mL/h)<input data-testid="ifr-rateMlPerHour" aria-label="Rate (mL/h)" value={rateMlPerHour} onChange={(e) => setRateMlPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ifr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ifr-output">{tab === "ifr-rate" && r0.ok && `Rate (mL/h)=${Number(r0.rateMlPerHour.toPrecision(6))}`} {tab === "ifr-duration" && r1.ok && `Duration (h)=${Number(r1.durationHours.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="ifr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
