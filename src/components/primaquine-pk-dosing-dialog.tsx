import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePrqG6pdGate, computePrqIndDose, computePrqMethbGate, parseStrictFinite } from "../lib/primaquine-pk-dosing-calc";
type Tab = "prq-ind-dose" | "prq-g6pd-gate" | "prq-methb-gate";
export function PrimaquinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("prq-ind-dose");
  const [reg, setReg] = useState("vivax_high"); const [g6pd, setG6pd] = useState("85"); const [mh, setMh] = useState("2.0");
  const dRes = useMemo(() => computePrqIndDose({ regimen: reg }), [reg]);
  const gRes = useMemo(() => { const v = parseStrictFinite(g6pd); return v === null ? { ok: false as const, error: "G6PD % must be finite." } : computePrqG6pdGate({ g6pdActivityPct: v }); }, [g6pd]);
  const mRes = useMemo(() => { const v = parseStrictFinite(mh); return v === null ? { ok: false as const, error: "MetHb % must be finite." } : computePrqMethbGate({ metHbPct: v }); }, [mh]);
  const active = tab === "prq-ind-dose" ? dRes : tab === "prq-g6pd-gate" ? gRes : mRes;
  return (<Dialog open={open} onClose={onClose} title="Primaquine PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["prq-ind-dose", "Regimen"], ["prq-g6pd-gate", "G6PD Gate"], ["prq-methb-gate", "MetHb Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`prq-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "prq-ind-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Radical-cure regimen</span><select aria-label="Primaquine radical cure regimen" data-testid="prq-reg" value={reg} onChange={(e) => setReg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="vivax_high">High-dose 30 mg base/day x14d</option><option value="vivax_std">Standard 15 mg base/day x14d</option></select></label>}
    {tab === "prq-g6pd-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Quantitative G6PD activity (% normal)</span><input aria-label="Quantitative G6PD activity percent" data-testid="prq-g6pd" value={g6pd} onChange={(e) => setG6pd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "prq-methb-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Methemoglobin (%)</span><input aria-label="Methemoglobin percent" data-testid="prq-mh" value={mh} onChange={(e) => setMh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="prq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="prq-output">{tab === "prq-ind-dose" && dRes.ok && `Base=${String(dRes.dailyBaseMg)}mg/day · ${dRes.schedule}`}{tab === "prq-g6pd-gate" && gRes.ok && `G6PD=${gRes.g6pdActivityPct.toFixed(1)}% · ${gRes.status}`}{tab === "prq-methb-gate" && mRes.ok && `MetHb=${mRes.metHbPct.toFixed(1)}% · ${mRes.status}`}</div>{onCreateTable && <Button data-testid="prq-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
