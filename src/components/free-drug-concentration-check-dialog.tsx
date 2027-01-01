import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFdcFree, computeFdcTotal, parseStrictFinite } from "../lib/free-drug-concentration-check-calc";
type Tab = "fdc-free" | "fdc-total";
// Batch 221 hub calculator: every input carries a visible label.
export function FreeDrugConcentrationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("fdc-free");
  const [totalConcentration, setTotalConcentration] = useState("100");
  const [freeFractionPercent, setFreeFractionPercent] = useState("5");
  const [freeConcentration, setFreeConcentration] = useState("5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalConcentration); const v1 = parseStrictFinite(freeFractionPercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFdcFree({ totalConcentration: v0, freeFractionPercent: v1 }); }, [totalConcentration, freeFractionPercent]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(freeConcentration); const v1 = parseStrictFinite(freeFractionPercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFdcTotal({ freeConcentration: v0, freeFractionPercent: v1 }); }, [freeConcentration, freeFractionPercent]);
  const active = tab === "fdc-free" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Free Drug Concentration"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["fdc-free", "Free"], ["fdc-total", "Total"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`fdc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "fdc-free" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total concentration<input data-testid="fdc-totalConcentration" aria-label="Total concentration" value={totalConcentration} onChange={(e) => setTotalConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Free fraction (%)<input data-testid="fdc-freeFractionPercent" aria-label="Free fraction (%)" value={freeFractionPercent} onChange={(e) => setFreeFractionPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "fdc-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Free concentration<input data-testid="fdc-freeConcentration" aria-label="Free concentration" value={freeConcentration} onChange={(e) => setFreeConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Free fraction (%)<input data-testid="fdc-freeFractionPercent" aria-label="Free fraction (%)" value={freeFractionPercent} onChange={(e) => setFreeFractionPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="fdc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fdc-output">{tab === "fdc-free" && r0.ok && `Free concentration=${Number(r0.freeConcentration.toPrecision(6))}`} {tab === "fdc-total" && r1.ok && `Total concentration=${Number(r1.totalConcentration.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="fdc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
