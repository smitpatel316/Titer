import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDdaTotal, computeDdaPerDose, parseStrictFinite } from "../lib/daily-dose-total-check-calc";
type Tab = "dda-total" | "dda-per-dose";
// Batch 222 hub calculator: every input carries a visible label.
export function DailyDoseTotalCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dda-total");
  const [doseMgPerAdministration, setDosemgperadministration] = useState("250");
  const [administrationsPerDay, setAdministrationsperday] = useState("3");
  const [totalDailyMg, setTotaldailymg] = useState("750");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(doseMgPerAdministration); const v1 = parseStrictFinite(administrationsPerDay); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDdaTotal({ doseMgPerAdministration: v0, administrationsPerDay: v1 }); }, [doseMgPerAdministration, administrationsPerDay]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalDailyMg); const v1 = parseStrictFinite(administrationsPerDay); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDdaPerDose({ totalDailyMg: v0, administrationsPerDay: v1 }); }, [totalDailyMg, administrationsPerDay]);
  const active = tab === "dda-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Daily Dose Total"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dda-total", "Daily total"], ["dda-per-dose", "Per dose"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dda-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dda-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose per administration (mg)<input data-testid="dda-doseMgPerAdministration" aria-label="Dose per administration (mg)" value={doseMgPerAdministration} onChange={(e) => setDosemgperadministration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Administrations per day (whole count)<input data-testid="dda-administrationsPerDay" aria-label="Administrations per day (whole count)" value={administrationsPerDay} onChange={(e) => setAdministrationsperday(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dda-per-dose" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total daily dose (mg/day)<input data-testid="dda-totalDailyMg" aria-label="Total daily dose (mg/day)" value={totalDailyMg} onChange={(e) => setTotaldailymg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Administrations per day (whole count)<input data-testid="dda-administrationsPerDay" aria-label="Administrations per day (whole count)" value={administrationsPerDay} onChange={(e) => setAdministrationsperday(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dda-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dda-output">{tab === "dda-total" && r0.ok && `Total daily dose (mg/day)=${String(Number(r0.totalDailyMg.toPrecision(6)))}`} {tab === "dda-per-dose" && r1.ok && `Dose per administration (mg)=${String(Number(r1.doseMgPerAdministration.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="dda-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
