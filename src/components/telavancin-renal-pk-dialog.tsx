import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTelaInfusion, computeTelaRenalGate, computeTelaWeightDose, parseStrictFinite } from "../lib/telavancin-renal-pk-calc";
type Tab = "tela-weight-dose" | "tela-renal-gate" | "tela-infusion-rate";
export function TelavancinRenalPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tela-weight-dose");
  const [wt, setWt] = useState("75"); const [crcl, setCrcl] = useState("40"); const [bag, setBag] = useState("250");
  const wRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeTelaWeightDose({ weightKg: v }); }, [wt]);
  const gRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeTelaRenalGate({ crclMlMin: v }); }, [crcl]);
  const iRes = useMemo(() => { const v = parseStrictFinite(bag); return v === null ? { ok: false as const, error: "Bag mL must be finite." } : computeTelaInfusion({ bagMl: v }); }, [bag]);
  const active = tab === "tela-weight-dose" ? wRes : tab === "tela-renal-gate" ? gRes : iRes;
  return (<Dialog open={open} onClose={onClose} title="Telavancin Renal PK"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tela-weight-dose", "Weight Dose"], ["tela-renal-gate", "Renal Gate"], ["tela-infusion-rate", "Infusion"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tel-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tela-weight-dose" && <input data-testid="tel-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tela-renal-gate" && <input data-testid="tel-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tela-infusion-rate" && <input data-testid="tel-bag" value={bag} onChange={(e) => setBag(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tel-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tel-output">{tab === "tela-weight-dose" && wRes.ok && `Dose=${wRes.doseMg.toFixed(0)} mg`}{tab === "tela-renal-gate" && gRes.ok && gRes.status}{tab === "tela-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(1)} mL/h`}</div>{onCreateTable && <Button data-testid="tel-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
