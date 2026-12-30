import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNitroCrclGate, computeNitroRegimen, computeNitroUrineMic, parseStrictFinite } from "../lib/nitrofurantoin-renal-pk-calc";
type Tab = "nitro-regimen" | "nitro-crcl-gate" | "nitro-urine-mic";
export function NitrofurantoinRenalPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("nitro-regimen");
  const [form, setForm] = useState<"macrobid" | "macrodantin">("macrobid"); const [crcl, setCrcl] = useState("45"); const [mic, setMic] = useState("16");
  const rRes = useMemo(() => computeNitroRegimen({ formulation: form }), [form]);
  const gRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeNitroCrclGate({ crclMlMin: v }); }, [crcl]);
  const uRes = useMemo(() => { const v = parseStrictFinite(mic); return v === null ? { ok: false as const, error: "MIC must be finite." } : computeNitroUrineMic({ micMgL: v }); }, [mic]);
  const active = tab === "nitro-regimen" ? rRes : tab === "nitro-crcl-gate" ? gRes : uRes;
  return (<Dialog open={open} onClose={onClose} title="Nitrofurantoin Renal PK"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["nitro-regimen", "Regimen"], ["nitro-crcl-gate", "CrCl Gate"], ["nitro-urine-mic", "Urine/MIC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`nit-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "nitro-regimen" && <select data-testid="nit-form" value={form} onChange={(e) => setForm(e.target.value as "macrobid" | "macrodantin")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="macrobid">Macrobid (100 q12h)</option><option value="macrodantin">Macrodantin (50 q6h)</option></select>}
    {tab === "nitro-crcl-gate" && <input data-testid="nit-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "nitro-urine-mic" && <input data-testid="nit-mic" value={mic} onChange={(e) => setMic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="nit-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nit-output">{tab === "nitro-regimen" && rRes.ok && `Daily=${rRes.dailyMg} mg`}{tab === "nitro-crcl-gate" && gRes.ok && gRes.status}{tab === "nitro-urine-mic" && uRes.ok && `Ratio=${uRes.ratio.toFixed(2)}x`}</div>{onCreateTable && <Button data-testid="nit-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
