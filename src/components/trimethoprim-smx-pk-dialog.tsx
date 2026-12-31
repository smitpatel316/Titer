import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTmpSmxRenalBand, computeTmpSmxTablets, computeTmpSmxWeightDose, parseStrictFinite } from "../lib/trimethoprim-smx-pk-calc";
type Tab = "tmpsmx-weight-dose" | "tmpsmx-renal-band" | "tmpsmx-tablets";
export function TrimethoprimSmxPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tmpsmx-weight-dose");
  // Single shared weight/indication/CrCl state: the Tablets tab derives its
  // dose from the current weight dose (renal-adjusted), never a stale
  // free-standing default (sweep198 M5).
  const [ind, setInd] = useState<"pjp" | "ssti">("pjp"); const [str, setStr] = useState<"ds" | "ss">("ds"); const [wt, setWt] = useState("64"); const [crcl, setCrcl] = useState("45");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); if (v === null) return { ok: false as const, error: "Weight must be finite." }; const c = parseStrictFinite(crcl); return c === null ? { ok: false as const, error: "CrCl must be finite." } : computeTmpSmxWeightDose({ weightKg: v, indication: ind, crclMlMin: c }); }, [wt, ind, crcl]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeTmpSmxRenalBand({ crclMlMin: v }); }, [crcl]);
  const tRes = useMemo(() => {
    if (!wRes.ok) return { ok: false as const, error: wRes.error };
    const adjusted = wRes.adjustedDailyTmpMg ?? wRes.dailyTmpMg;
    if (adjusted <= 0) return { ok: false as const, error: "Renal factor 0% — avoid or HD protocol; no tablet dose." };
    return computeTmpSmxTablets({ dailyTmpMg: adjusted, tabletStrength: str, dosesPerDay: wRes.dosesPerDay });
  }, [wRes, str]);
  const active = tab === "tmpsmx-weight-dose" ? wRes : tab === "tmpsmx-renal-band" ? rRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="TMP-SMX PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tmpsmx-weight-dose", "Weight"], ["tmpsmx-renal-band", "Renal"], ["tmpsmx-tablets", "Tablets"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tmp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab !== "tmpsmx-renal-band" && <select aria-label="Indication" data-testid="tmp-ind" value={ind} onChange={(e) => setInd(e.target.value as "pjp" | "ssti")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="pjp">PJP (15 mg/kg/day TMP)</option><option value="ssti">SSTI (8 mg/kg/day TMP)</option></select>}
    {tab !== "tmpsmx-renal-band" && <label className="flex items-center gap-2 text-secondary">Weight (kg)<input aria-label="Weight (kg)" data-testid="tmp-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    <label className="flex items-center gap-2 text-secondary">CrCl (mL/min)<input aria-label="CrCl (mL/min)" data-testid="tmp-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {tab === "tmpsmx-tablets" && <select aria-label="Tablet strength" data-testid="tmp-str" value={str} onChange={(e) => setStr(e.target.value as "ds" | "ss")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="ds">DS (160/800 mg)</option><option value="ss">SS (80/400 mg)</option></select>}
    {!active.ok ? <div role="alert" data-testid="tmp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tmp-output">{tab === "tmpsmx-weight-dose" && wRes.ok && `TMP=${wRes.dailyTmpMg.toFixed(0)} mg/d unadjusted, renal-adjusted=${(wRes.adjustedDailyTmpMg ?? wRes.dailyTmpMg).toFixed(0)} mg/d, SMX=${wRes.dailySmxMg.toFixed(0)} mg/d — ${wRes.note}`}{tab === "tmpsmx-renal-band" && rRes.ok && `Factor=${rRes.doseFactorPct}% — ${rRes.guidance}`}{tab === "tmpsmx-tablets" && tRes.ok && wRes.ok && `Tabs=${tRes.tabletsPerDay.toFixed(1)}/d exact ${tRes.tabletsPerDay.toFixed(2)} (nearest half ${tRes.nearestHalfTabletsPerDay.toFixed(1)}/d) from renal-adjusted ${(wRes.adjustedDailyTmpMg ?? wRes.dailyTmpMg).toFixed(0)} mg/d TMP — ${tRes.roundingNote}`}</div>{onCreateTable && <Button data-testid="tmp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
