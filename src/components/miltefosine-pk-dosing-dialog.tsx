import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMltOrganGate, computeMltPregGate, computeMltWtDose, parseStrictFinite } from "../lib/miltefosine-pk-dosing-calc";
type Tab = "mlt-wt-dose" | "mlt-preg-gate" | "mlt-organ-gate";
export function MiltefosinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mlt-wt-dose");
  const [wt, setWt] = useState("55"); const [preg, setPreg] = useState("negative_contraception"); const [alt, setAlt] = useState("1.1"); const [scr, setScr] = useState("1.0");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeMltWtDose({ weightKg: v }); }, [wt]);
  const pRes = useMemo(() => computeMltPregGate({ pregStatus: preg }), [preg]);
  const oRes = useMemo(() => {
    const a = parseStrictFinite(alt); const s = parseStrictFinite(scr);
    if (a === null || s === null) return { ok: false as const, error: "ALT and SCr ratios must be finite." };
    return computeMltOrganGate({ altUlnRatio: a, scrRatio: s });
  }, [alt, scr]);
  const active = tab === "mlt-wt-dose" ? wRes : tab === "mlt-preg-gate" ? pRes : oRes;
  return (<Dialog open={open} onClose={onClose} title="Miltefosine PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["mlt-wt-dose", "Weight Dose"], ["mlt-preg-gate", "Pregnancy Gate"], ["mlt-organ-gate", "Hepatic / Renal"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mlt-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "mlt-wt-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg, &gt;= 30)</span><input aria-label="Weight in kg" data-testid="mlt-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "mlt-preg-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Pregnancy / contraception status</span><select aria-label="Pregnancy and contraception status" data-testid="mlt-preg" value={preg} onChange={(e) => setPreg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="negative_contraception">Negative + contraception (5 mo post)</option><option value="negative_no_contraception">Negative, no contraception</option><option value="pregnant">Pregnant</option></select></label>}
    {tab === "mlt-organ-gate" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>ALT (x ULN)</span><input aria-label="ALT multiple of ULN" data-testid="mlt-alt" value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>SCr (x baseline)</span><input aria-label="Serum creatinine multiple of baseline" data-testid="mlt-scr" value={scr} onChange={(e) => setScr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {!active.ok ? <div role="alert" data-testid="mlt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mlt-output">{tab === "mlt-wt-dose" && wRes.ok && `Daily=${String(wRes.dailyMg)}mg/day · ${wRes.schedule}`}{tab === "mlt-preg-gate" && pRes.ok && `Status=${pRes.pregStatus} · ${pRes.status}`}{tab === "mlt-organ-gate" && oRes.ok && `ALT=${oRes.altUlnRatio.toFixed(2)}x · SCr=${oRes.scrRatio.toFixed(2)}x · ${oRes.status}`}</div>{onCreateTable && <Button data-testid="mlt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
