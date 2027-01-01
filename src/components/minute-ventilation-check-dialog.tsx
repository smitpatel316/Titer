import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMvnVentilation, computeMvnTidal, parseStrictFinite } from "../lib/minute-ventilation-check-calc";
type Tab = "mvn-ventilation" | "mvn-tidal";
// Batch 224 hub calculator: every input carries a visible label.
export function MinuteVentilationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mvn-ventilation");
  const [tidalVolumeMl, setTidalVolumeMl] = useState("500");
  const [breathsPerMinute, setBreathsPerMinute] = useState("12");
  const [minuteVentilationMlPerMinute, setMinuteVentilationMlPerMinute] = useState("6000");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(tidalVolumeMl); const v1 = parseStrictFinite(breathsPerMinute); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMvnVentilation({ tidalVolumeMl: v0, breathsPerMinute: v1 }); }, [tidalVolumeMl, breathsPerMinute]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(minuteVentilationMlPerMinute); const v1 = parseStrictFinite(breathsPerMinute); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeMvnTidal({ minuteVentilationMlPerMinute: v0, breathsPerMinute: v1 }); }, [minuteVentilationMlPerMinute, breathsPerMinute]);
  const active = tab === "mvn-ventilation" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Minute Ventilation"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mvn-ventilation", "Minute ventilation (mL/min)"], ["mvn-tidal", "Tidal volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mvn-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mvn-ventilation" && <><label className="flex flex-col gap-1 text-xs text-secondary">Tidal volume (mL)<input data-testid="mvn-tidalVolumeMl" aria-label="Tidal volume (mL)" value={tidalVolumeMl} onChange={(e) => setTidalVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Breaths per minute<input data-testid="mvn-breathsPerMinute" aria-label="Breaths per minute" value={breathsPerMinute} onChange={(e) => setBreathsPerMinute(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "mvn-tidal" && <><label className="flex flex-col gap-1 text-xs text-secondary">Minute ventilation (mL/min)<input data-testid="mvn-minuteVentilationMlPerMinute" aria-label="Minute ventilation (mL/min)" value={minuteVentilationMlPerMinute} onChange={(e) => setMinuteVentilationMlPerMinute(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Breaths per minute<input data-testid="mvn-breathsPerMinute" aria-label="Breaths per minute" value={breathsPerMinute} onChange={(e) => setBreathsPerMinute(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="mvn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mvn-output">{tab === "mvn-ventilation" && r0.ok && `Minute ventilation (mL/min)=${String(Number(r0.minuteVentilationMlPerMinute.toPrecision(6)))}`} {tab === "mvn-tidal" && r1.ok && `Tidal volume (mL)=${String(Number(r1.tidalVolumeMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="mvn-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
