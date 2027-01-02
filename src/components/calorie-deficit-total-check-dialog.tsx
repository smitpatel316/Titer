import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCdtTotal, computeCdtDays, parseStrictFinite } from "../lib/calorie-deficit-total-check-calc";
type Tab = "cdt-total" | "cdt-days";
// Batch 226 hub calculator: every input carries a visible label.
export function CalorieDeficitTotalCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cdt-total");
  const [dailyDeficitKcal, setDailyDeficitKcal] = useState("500");
  const [dayCount, setDayCount] = useState("14");
  const [totalDeficitKcal, setTotalDeficitKcal] = useState("7000");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(dailyDeficitKcal); const v1 = parseStrictFinite(dayCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCdtTotal({ dailyDeficitKcal: v0, dayCount: v1 }); }, [dailyDeficitKcal, dayCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalDeficitKcal); const v1 = parseStrictFinite(dailyDeficitKcal); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCdtDays({ totalDeficitKcal: v0, dailyDeficitKcal: v1 }); }, [totalDeficitKcal, dailyDeficitKcal]);
  const active = tab === "cdt-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Calorie Deficit Total"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cdt-total", "Total calorie deficit (kcal)"], ["cdt-days", "Day count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cdt-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cdt-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Daily calorie deficit (kcal/day)<input data-testid="cdt-dailyDeficitKcal" aria-label="Daily calorie deficit (kcal/day)" value={dailyDeficitKcal} onChange={(e) => setDailyDeficitKcal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Day count<input data-testid="cdt-dayCount" aria-label="Day count" value={dayCount} onChange={(e) => setDayCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cdt-days" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total calorie deficit (kcal)<input data-testid="cdt-totalDeficitKcal" aria-label="Total calorie deficit (kcal)" value={totalDeficitKcal} onChange={(e) => setTotalDeficitKcal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Daily calorie deficit (kcal/day)<input data-testid="cdt-dailyDeficitKcal" aria-label="Daily calorie deficit (kcal/day)" value={dailyDeficitKcal} onChange={(e) => setDailyDeficitKcal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cdt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cdt-output">{tab === "cdt-total" && r0.ok && `Total calorie deficit (kcal)=${(Number.isInteger(r0.totalDeficitKcal) ? String(r0.totalDeficitKcal) : String(Number(r0.totalDeficitKcal.toPrecision(6))))}`} {tab === "cdt-days" && r1.ok && `Day count=${String(r1.dayCount)}`} </div>{onCreateTable && <Button data-testid="cdt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
