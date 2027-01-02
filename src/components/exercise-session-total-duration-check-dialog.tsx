import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEstTotal, computeEstSessions, parseStrictFinite } from "../lib/exercise-session-total-duration-check-calc";
type Tab = "est-total" | "est-sessions";
// Batch 226 hub calculator: every input carries a visible label.
export function ExerciseSessionTotalDurationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("est-total");
  const [sessionCount, setSessionCount] = useState("12");
  const [minutesPerSession, setMinutesPerSession] = useState("45");
  const [totalDurationMinutes, setTotalDurationMinutes] = useState("540");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(sessionCount); const v1 = parseStrictFinite(minutesPerSession); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEstTotal({ sessionCount: v0, minutesPerSession: v1 }); }, [sessionCount, minutesPerSession]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalDurationMinutes); const v1 = parseStrictFinite(minutesPerSession); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEstSessions({ totalDurationMinutes: v0, minutesPerSession: v1 }); }, [totalDurationMinutes, minutesPerSession]);
  const active = tab === "est-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Exercise Session Total Duration"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["est-total", "Total exercise duration (minutes)"], ["est-sessions", "Session count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`est-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "est-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Session count<input data-testid="est-sessionCount" aria-label="Session count" value={sessionCount} onChange={(e) => setSessionCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minutes per session<input data-testid="est-minutesPerSession" aria-label="Minutes per session" value={minutesPerSession} onChange={(e) => setMinutesPerSession(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "est-sessions" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total exercise duration (minutes)<input data-testid="est-totalDurationMinutes" aria-label="Total exercise duration (minutes)" value={totalDurationMinutes} onChange={(e) => setTotalDurationMinutes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Minutes per session<input data-testid="est-minutesPerSession" aria-label="Minutes per session" value={minutesPerSession} onChange={(e) => setMinutesPerSession(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="est-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="est-output">{tab === "est-total" && r0.ok && `Total exercise duration (minutes)=${(Number.isInteger(r0.totalDurationMinutes) ? String(r0.totalDurationMinutes) : String(Number(r0.totalDurationMinutes.toPrecision(6))))}`} {tab === "est-sessions" && r1.ok && `Session count=${String(r1.sessionCount)}`} </div>{onCreateTable && <Button data-testid="est-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
