import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePmrMass, computePmrConcentration, parseStrictFinite } from "../lib/primer-mass-per-reaction-check-calc";
type Tab = "pmr-mass" | "pmr-concentration";
// Batch 227 hub calculator: every input carries a visible label.
export function PrimerMassPerReactionCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pmr-mass");
  const [primerConcentrationNgPerUl, setPrimerConcentrationNgPerUl] = useState("10");
  const [primerVolumeUl, setPrimerVolumeUl] = useState("2");
  const [primerMassNg, setPrimerMassNg] = useState("20");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(primerConcentrationNgPerUl); const v1 = parseStrictFinite(primerVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePmrMass({ primerConcentrationNgPerUl: v0, primerVolumeUl: v1 }); }, [primerConcentrationNgPerUl, primerVolumeUl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(primerMassNg); const v1 = parseStrictFinite(primerVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePmrConcentration({ primerMassNg: v0, primerVolumeUl: v1 }); }, [primerMassNg, primerVolumeUl]);
  const active = tab === "pmr-mass" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Primer Mass per Reaction"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pmr-mass", "Primer mass (ng)"], ["pmr-concentration", "Primer concentration (ng/uL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pmr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pmr-mass" && <><label className="flex flex-col gap-1 text-xs text-secondary">Primer concentration (ng/uL)<input data-testid="pmr-primerConcentrationNgPerUl" aria-label="Primer concentration (ng/uL)" value={primerConcentrationNgPerUl} onChange={(e) => setPrimerConcentrationNgPerUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Primer volume (uL)<input data-testid="pmr-primerVolumeUl" aria-label="Primer volume (uL)" value={primerVolumeUl} onChange={(e) => setPrimerVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "pmr-concentration" && <><label className="flex flex-col gap-1 text-xs text-secondary">Primer mass (ng)<input data-testid="pmr-primerMassNg" aria-label="Primer mass (ng)" value={primerMassNg} onChange={(e) => setPrimerMassNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Primer volume (uL)<input data-testid="pmr-primerVolumeUl" aria-label="Primer volume (uL)" value={primerVolumeUl} onChange={(e) => setPrimerVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="pmr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pmr-output">{tab === "pmr-mass" && r0.ok && `Primer mass (ng)=${String(Number(r0.primerMassNg.toPrecision(6)))}`} {tab === "pmr-concentration" && r1.ok && `Primer concentration (ng/uL)=${String(Number(r1.primerConcentrationNgPerUl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="pmr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
