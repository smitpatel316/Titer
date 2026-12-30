import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeErtapenemAlbuminFu, computeErtapenemFtMic, computeErtapenemRenalDose, parseStrictFinite } from "../lib/ertapenem-renal-pkpd-calc";
type Tab = "ertapenem-ft-mic" | "ertapenem-renal-dose" | "ertapenem-albumin-fu";
export function ErtapenemRenalPkpdDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ertapenem-ft-mic");
  const [dose, setDose] = useState("1000"); const [crcl, setCrcl] = useState("60"); const [alb, setAlb] = useState("2.5");
  const fRes = useMemo(() => { const d = parseStrictFinite(dose), c = parseStrictFinite(crcl); return d === null || c === null ? { ok: false as const, error: "Inputs must be finite." } : computeErtapenemFtMic({ doseMg: d, intervalHr: 24, infusionHr: 0.5, crclMlMin: c, weightKg: 70, micMgL: 0.5 }); }, [dose, crcl]);
  const rRes = useMemo(() => { const c = parseStrictFinite(crcl); return c === null ? { ok: false as const, error: "CrCl must be finite." } : computeErtapenemRenalDose({ crclMlMin: c }); }, [crcl]);
  const aRes = useMemo(() => { const a = parseStrictFinite(alb); return a === null ? { ok: false as const, error: "Albumin must be finite." } : computeErtapenemAlbuminFu({ albuminGdL: a }); }, [alb]);
  const active = tab === "ertapenem-ft-mic" ? fRes : tab === "ertapenem-renal-dose" ? rRes : aRes;
  return (<Dialog open={open} onClose={onClose} title="Ertapenem Renal PK/PD"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ertapenem-ft-mic", "fT > MIC"], ["ertapenem-renal-dose", "Renal"], ["ertapenem-albumin-fu", "Albumin fu"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ert-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ertapenem-ft-mic" && <div className="grid grid-cols-2 gap-2"><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="ert-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "ertapenem-renal-dose" && <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ertapenem-albumin-fu" && <input value={alb} onChange={(e) => setAlb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="ert-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ert-output">{tab === "ertapenem-ft-mic" && fRes.ok && `fT>MIC=${fRes.ftAboveMicPct.toFixed(1)}% (assumes q24h, 0.5 h infusion, 70 kg, MIC 0.5 mg/L)`}{tab === "ertapenem-renal-dose" && rRes.ok && rRes.recommendedRegimen}{tab === "ertapenem-albumin-fu" && aRes.ok && `fu=${aRes.adjustedFu.toFixed(3)}`}</div>{onCreateTable && <Button data-testid="ert-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
