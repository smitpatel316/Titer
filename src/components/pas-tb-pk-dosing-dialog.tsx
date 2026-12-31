import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePasPacketDose, computePasRenalGate, computePasTshGiGate, parseStrictFinite } from "../lib/pas-tb-pk-dosing-calc";
type Tab = "pas-packet-dose" | "pas-renal-gate" | "pas-tsh-gi-gate";
export function PasTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pas-packet-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [tsh, setTsh] = useState("2.5"); const [gi, setGi] = useState("1");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computePasPacketDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computePasRenalGate({ crcl: v }); }, [crcl]);
  const gRes = useMemo(() => { const v = parseStrictFinite(tsh); return v === null ? { ok: false as const, error: "TSH must be finite." } : computePasTshGiGate({ tshMiul: v, giGrade: parseStrictFinite(gi) ?? Number.NaN }); }, [tsh, gi]);
  const active = tab === "pas-packet-dose" ? wRes : tab === "pas-renal-gate" ? rRes : gRes;
  return (<Dialog open={open} onClose={onClose} title="PAS TB PK Dosing Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pas-packet-dose", "Packet Dose"], ["pas-renal-gate", "Renal Gate"], ["pas-tsh-gi-gate", "TSH/GI Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pas-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pas-packet-dose" && <input aria-label="Weight (kg)" data-testid="pas-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "pas-renal-gate" && <input aria-label="CrCl (mL/min)" data-testid="pas-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "pas-tsh-gi-gate" && <><input aria-label="TSH (mIU/L)" data-testid="pas-tsh" value={tsh} onChange={(e) => setTsh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input aria-label="GI grade" data-testid="pas-gi" value={gi} onChange={(e) => setGi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {!active.ok ? <div role="alert" data-testid="pas-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pas-output">{tab === "pas-packet-dose" && wRes.ok && `Dose=${wRes.dailyG.toFixed(1)}g · Packets=${wRes.packets4g}`}{tab === "pas-renal-gate" && rRes.ok && `CrCl=${rRes.crcl.toFixed(0)} · ${rRes.guidance}`}{tab === "pas-tsh-gi-gate" && gRes.ok && `TSH=${gRes.tshMiul.toFixed(1)} · ${gRes.status}`}</div>{onCreateTable && <Button data-testid="pas-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
