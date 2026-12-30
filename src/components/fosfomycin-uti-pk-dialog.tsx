import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFosfoRegimen, computeFosfoRenalGate, computeFosfoUrineMic, parseStrictFinite } from "../lib/fosfomycin-uti-pk-calc";
type Tab = "fosfo-regimen" | "fosfo-renal-gate" | "fosfo-urine-mic";
export function FosfomycinUtiPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("fosfo-regimen");
  const [reg, setReg] = useState<"oral_single" | "oral_complicated" | "iv_systemic">("oral_single"); const [crcl, setCrcl] = useState("35"); const [mic, setMic] = useState("64");
  const rRes = useMemo(() => computeFosfoRegimen({ regimen: reg }), [reg]);
  const gRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeFosfoRenalGate({ crclMlMin: v }); }, [crcl]);
  const uRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeFosfoUrineMic({ micMgL: v }); }, [mic]);
  const active = tab === "fosfo-regimen" ? rRes : tab === "fosfo-renal-gate" ? gRes : uRes;
  return (<Dialog open={open} onClose={onClose} title="Fosfomycin UTI PK"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["fosfo-regimen", "Regimen"], ["fosfo-renal-gate", "Renal Gate"], ["fosfo-urine-mic", "Urine/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`fos-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "fosfo-regimen" && <select data-testid="fos-reg" value={reg} onChange={(e) => setReg(e.target.value as "oral_single" | "oral_complicated" | "iv_systemic")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="oral_single">Oral 3 g × 1</option><option value="oral_complicated">Oral 3 g × 3</option><option value="iv_systemic">IV 4 g q8h</option></select>}
    {tab === "fosfo-renal-gate" && <input data-testid="fos-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "fosfo-urine-mic" && <input data-testid="fos-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="fos-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fos-output">{tab === "fosfo-regimen" && rRes.ok && `Dose=${rRes.doseG} g`}{tab === "fosfo-renal-gate" && gRes.ok && gRes.status}{tab === "fosfo-urine-mic" && uRes.ok && `Ratio=${uRes.ratio.toFixed(2)}x`}</div>{onCreateTable && <Button data-testid="fos-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
