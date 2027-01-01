import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSscCss, computeSscRate, parseStrictFinite } from "../lib/steady-state-concentration-check-calc";
type Tab = "ssc-css" | "ssc-rate";
// Batch 221 hub calculator: every input carries a visible label.
export function SteadyStateConcentrationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ssc-css");
  const [doseRateMgPerHour, setDoseRateMgPerHour] = useState("10");
  const [clearanceLPerHour, setClearanceLPerHour] = useState("5");
  const [cssMgPerL, setCssMgPerL] = useState("2");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(doseRateMgPerHour); const v1 = parseStrictFinite(clearanceLPerHour); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSscCss({ doseRateMgPerHour: v0, clearanceLPerHour: v1 }); }, [doseRateMgPerHour, clearanceLPerHour]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(cssMgPerL); const v1 = parseStrictFinite(clearanceLPerHour); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSscRate({ cssMgPerL: v0, clearanceLPerHour: v1 }); }, [cssMgPerL, clearanceLPerHour]);
  const active = tab === "ssc-css" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Steady-State Concentration"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ssc-css", "Css"], ["ssc-rate", "Dose rate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ssc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ssc-css" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose rate (mg/h)<input data-testid="ssc-doseRateMgPerHour" aria-label="Dose rate (mg/h)" value={doseRateMgPerHour} onChange={(e) => setDoseRateMgPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Clearance (L/h)<input data-testid="ssc-clearanceLPerHour" aria-label="Clearance (L/h)" value={clearanceLPerHour} onChange={(e) => setClearanceLPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ssc-rate" && <><label className="flex flex-col gap-1 text-xs text-secondary">Css (mg/L)<input data-testid="ssc-cssMgPerL" aria-label="Css (mg/L)" value={cssMgPerL} onChange={(e) => setCssMgPerL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Clearance (L/h)<input data-testid="ssc-clearanceLPerHour" aria-label="Clearance (L/h)" value={clearanceLPerHour} onChange={(e) => setClearanceLPerHour(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ssc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ssc-output">{tab === "ssc-css" && r0.ok && `Css (mg/L)=${Number(r0.cssMgPerL.toPrecision(6))}`} {tab === "ssc-rate" && r1.ok && `Dose rate (mg/h)=${Number(r1.doseRateMgPerHour.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="ssc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
