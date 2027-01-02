import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePrmRenalGate, computePrmUlcerGate, computePrmWtDose, parseStrictFinite } from "../lib/paromomycin-pk-dosing-calc";
type Tab = "prm-wt-dose" | "prm-ulcer-gate" | "prm-renal-gate";
export function ParomomycinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("prm-wt-dose");
  const [wt, setWt] = useState("60"); const [mgKg, setMgKg] = useState("30"); const [bowel, setBowel] = useState("intact"); const [crcl, setCrcl] = useState("85");
  const wRes = useMemo(() => {
    const w = parseStrictFinite(wt); const m = parseStrictFinite(mgKg);
    if (w === null || m === null) return { ok: false as const, error: "Weight and mg/kg/day must be finite." };
    return computePrmWtDose({ weightKg: w, mgPerKgDay: m });
  }, [wt, mgKg]);
  const uRes = useMemo(() => computePrmUlcerGate({ bowelStatus: bowel }), [bowel]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computePrmRenalGate({ crclMlMin: v }); }, [crcl]);
  const active = tab === "prm-wt-dose" ? wRes : tab === "prm-ulcer-gate" ? uRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="Paromomycin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["prm-wt-dose", "Weight Dose"], ["prm-ulcer-gate", "Mucosal Gate"], ["prm-renal-gate", "Renal / Oto"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`prm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "prm-wt-dose" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight in kg" data-testid="prm-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Target (25-35 mg/kg/day)</span><input aria-label="Target dose mg per kg per day" data-testid="prm-mgkg" value={mgKg} onChange={(e) => setMgKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "prm-ulcer-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Intestinal mucosal status</span><select aria-label="Intestinal mucosal status" data-testid="prm-bowel" value={bowel} onChange={(e) => setBowel(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="intact">Intact GI mucosa</option><option value="ulcerated_or_ibd">Ulcerative bowel lesion / IBD</option></select></label>}
    {tab === "prm-renal-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Creatinine clearance (mL/min)</span><input aria-label="Creatinine clearance mL per min" data-testid="prm-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="prm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="prm-output">{tab === "prm-wt-dose" && wRes.ok && `TID=${String(wRes.tidMg)}mg (${String(wRes.tidCaps250)}x250mg cap)`}{tab === "prm-ulcer-gate" && uRes.ok && `Mucosa=${uRes.bowelStatus} · ${uRes.status}`}{tab === "prm-renal-gate" && rRes.ok && `CrCl=${rRes.crclMlMin.toFixed(0)} · ${rRes.status}`}</div>{onCreateTable && <Button data-testid="prm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
