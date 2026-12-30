import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTmpSmxRenalBand, computeTmpSmxTablets, computeTmpSmxWeightDose, parseStrictFinite } from "../lib/trimethoprim-smx-pk-calc";
type Tab = "tmpsmx-weight-dose" | "tmpsmx-renal-band" | "tmpsmx-tablets";
export function TrimethoprimSmxPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tmpsmx-weight-dose");
  const [ind, setInd] = useState<"pjp" | "ssti">("pjp"); const [str, setStr] = useState<"ds" | "ss">("ds"); const [wt, setWt] = useState("64"); const [crcl, setCrcl] = useState("45"); const [tmp, setTmp] = useState("960");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeTmpSmxWeightDose({ weightKg: v, indication: ind }); }, [wt, ind]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeTmpSmxRenalBand({ crclMlMin: v }); }, [crcl]);
  const tRes = useMemo(() => { const v = parseStrictFinite(tmp); return v === null ? { ok: false as const, error: "Dose must be finite." } : computeTmpSmxTablets({ dailyTmpMg: v, tabletStrength: str }); }, [tmp, str]);
  const active = tab === "tmpsmx-weight-dose" ? wRes : tab === "tmpsmx-renal-band" ? rRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="TMP-SMX PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tmpsmx-weight-dose", "Weight"], ["tmpsmx-renal-band", "Renal"], ["tmpsmx-tablets", "Tablets"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tmp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tmpsmx-weight-dose" && <select aria-label="Indication" data-testid="tmp-ind" value={ind} onChange={(e) => setInd(e.target.value as "pjp" | "ssti")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="pjp">PJP (15 mg/kg/day TMP)</option><option value="ssti">SSTI (8 mg/kg/day TMP)</option></select>}
    {tab === "tmpsmx-weight-dose" && <input data-testid="tmp-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tmpsmx-renal-band" && <input data-testid="tmp-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tmpsmx-tablets" && <select aria-label="Tablet strength" data-testid="tmp-str" value={str} onChange={(e) => setStr(e.target.value as "ds" | "ss")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="ds">DS (160/800 mg)</option><option value="ss">SS (80/400 mg)</option></select>}
    {tab === "tmpsmx-tablets" && <input data-testid="tmp-dose" value={tmp} onChange={(e) => setTmp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tmp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tmp-output">{tab === "tmpsmx-weight-dose" && wRes.ok && `TMP=${wRes.dailyTmpMg.toFixed(0)} mg/d`}{tab === "tmpsmx-renal-band" && rRes.ok && `Factor=${rRes.doseFactorPct}%`}{tab === "tmpsmx-tablets" && tRes.ok && `Tabs=${tRes.tabletsPerDay.toFixed(1)}/d`}</div>{onCreateTable && <Button data-testid="tmp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
