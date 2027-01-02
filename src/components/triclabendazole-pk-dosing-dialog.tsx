import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTcbBiliaryGate, computeTcbQtcGate, computeTcbWtDose, parseStrictFinite } from "../lib/triclabendazole-pk-dosing-calc";
type Tab = "tcb-wt-dose" | "tcb-qtc-gate" | "tcb-biliary-gate";
export function TriclabendazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tcb-wt-dose");
  const [wt, setWt] = useState("62.5"); const [qtc, setQtc] = useState("420"); const [alt, setAlt] = useState("1.4");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeTcbWtDose({ weightKg: v }); }, [wt]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qtc); return v === null ? { ok: false as const, error: "QTc must be finite." } : computeTcbQtcGate({ qtcMs: v }); }, [qtc]);
  const bRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT ratio must be finite." } : computeTcbBiliaryGate({ altUlnRatio: v }); }, [alt]);
  const active = tab === "tcb-wt-dose" ? wRes : tab === "tcb-qtc-gate" ? qRes : bRes;
  return (<Dialog open={open} onClose={onClose} title="Triclabendazole PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tcb-wt-dose", "Weight Dose"], ["tcb-qtc-gate", "QTc Gate"], ["tcb-biliary-gate", "Biliary / LFT"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tcb-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tcb-wt-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg, &gt;= 12)</span><input aria-label="Weight in kg" data-testid="tcb-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "tcb-qtc-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Baseline QTc (ms)</span><input aria-label="Baseline QTc milliseconds" data-testid="tcb-qtc" value={qtc} onChange={(e) => setQtc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "tcb-biliary-gate" && <label className="flex flex-col gap-1 text-secondary"><span>ALT (x ULN)</span><input aria-label="ALT multiple of ULN" data-testid="tcb-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="tcb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tcb-output">{tab === "tcb-wt-dose" && wRes.ok && `PerDose=${String(wRes.roundedPerDoseMg)}mg q12h x2 (Total=${String(wRes.totalCourseMg)}mg)`}{tab === "tcb-qtc-gate" && qRes.ok && `QTc=${qRes.qtcMs.toFixed(0)}ms · ${qRes.status}`}{tab === "tcb-biliary-gate" && bRes.ok && `ALT=${bRes.altUlnRatio.toFixed(2)}x · ${bRes.status}`}</div>{onCreateTable && <Button data-testid="tcb-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
