import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeProSafetyGate, computeProTabCourse, computeProWeightDose, parseStrictFinite } from "../lib/prothionamide-pk-dosing-calc";
type Tab = "pro-weight-dose" | "pro-tab-course" | "pro-safety-gate";
export function ProthionamidePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pro-weight-dose");
  const [wt, setWt] = useState("60"); const [days, setDays] = useState("180"); const [alt, setAlt] = useState("1.2"); const [mgkg, setMgkg] = useState("15"); const [dmg, setDmg] = useState("750"); const [tsh, setTsh] = useState("3.0");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeProWeightDose({ weightKg: v, mgPerKg: parseStrictFinite(mgkg) ?? Number.NaN }); }, [wt, mgkg]);
  const cRes = useMemo(() => { const v = parseStrictFinite(days); return v === null ? { ok: false as const, error: "Days must be finite." } : computeProTabCourse({ days: v, dailyMg: parseStrictFinite(dmg) ?? Number.NaN }); }, [days, dmg]);
  const gRes = useMemo(() => { const v = parseStrictFinite(alt); return v === null ? { ok: false as const, error: "ALT/ULN must be finite." } : computeProSafetyGate({ altUln: v, tshMiul: parseStrictFinite(tsh) ?? Number.NaN }); }, [alt, tsh]);
  const active = tab === "pro-weight-dose" ? wRes : tab === "pro-tab-course" ? cRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="Prothionamide PK Dosing Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pro-weight-dose", "Weight Dose"], ["pro-tab-course", "Tab Course"], ["pro-safety-gate", "Safety Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pro-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pro-weight-dose" && <><input data-testid="pro-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="pro-mgkg" value={mgkg} onChange={(e) => setMgkg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "pro-tab-course" && <><input data-testid="pro-days" value={days} onChange={(e) => setDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="pro-dmg" value={dmg} onChange={(e) => setDmg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "pro-safety-gate" && <><input data-testid="pro-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="pro-tsh" value={tsh} onChange={(e) => setTsh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {!active.ok ? <div role="alert" data-testid="pro-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pro-output">{tab === "pro-weight-dose" && wRes.ok && `Dose=${wRes.dailyMg.toFixed(0)}mg · Tabs=${wRes.tabs250}`}{tab === "pro-tab-course" && cRes.ok && `TotalTabs=${cRes.totalTabs}`}{tab === "pro-safety-gate" && gRes.ok && `ALT=${gRes.altUln.toFixed(1)} · ${gRes.status}`}</div>{onCreateTable && <Button data-testid="pro-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
