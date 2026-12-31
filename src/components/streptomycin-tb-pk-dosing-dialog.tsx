import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStmOtoGate, computeStmRenalGate, computeStmWeightDose, parseStrictFinite } from "../lib/streptomycin-tb-pk-dosing-calc";
type Tab = "stm-weight-dose" | "stm-renal-gate" | "stm-oto-gate";
export function StreptomycinTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("stm-weight-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("75"); const [tr, setTr] = useState("1.2"); const [age, setAge] = useState("45"); const [tin, setTin] = useState("none");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); const a = parseStrictFinite(age); return v === null || a === null ? { ok: false as const, error: "Weight and age must be finite." } : computeStmWeightDose({ weightKg: v, ageYr: a }); }, [wt, age]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeStmRenalGate({ crClMlMin: v }); }, [crcl]);
  const oRes = useMemo(() => { const v = parseStrictFinite(tr); return v === null ? { ok: false as const, error: "Trough must be finite." } : computeStmOtoGate({ troughUgMl: v, tinnitus: tin }); }, [tr, tin]);
  const active = tab === "stm-weight-dose" ? dRes : tab === "stm-renal-gate" ? rRes : oRes;
  return (<Dialog open={open} onClose={onClose} title="Streptomycin TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["stm-weight-dose", "Weight Dose"], ["stm-renal-gate", "Renal Gate"], ["stm-oto-gate", "Oto/Trough"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`stm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "stm-weight-dose" && <><input data-testid="stm-wt" aria-label="Weight kg" placeholder="Weight kg" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="stm-age" aria-label="Age years" placeholder="Age (yr, cap 750 mg if >= 60)" value={age} onChange={(e) => setAge(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "stm-renal-gate" && <input aria-label="CrCl (mL/min)" data-testid="stm-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "stm-oto-gate" && <><input data-testid="stm-tr" aria-label="Trough ug/mL" placeholder="Trough µg/mL" value={tr} onChange={(e) => setTr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><select data-testid="stm-tin" aria-label="Tinnitus" value={tin} onChange={(e) => setTin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="none">No tinnitus</option><option value="mild">Mild tinnitus</option><option value="severe">Severe tinnitus / vestibular</option></select></>}
    {!active.ok ? <div role="alert" data-testid="stm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="stm-output">{tab === "stm-weight-dose" && dRes.ok && `Dose=${dRes.doseMg}mg (cap ${dRes.maxCapMg}mg)`}{tab === "stm-renal-gate" && rRes.ok && `CrCl=${rRes.crClMlMin} · ${rRes.schedule}`}{tab === "stm-oto-gate" && oRes.ok && `Trough=${oRes.troughUgMl} · ${oRes.status}`}</div>{onCreateTable && <Button data-testid="stm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
