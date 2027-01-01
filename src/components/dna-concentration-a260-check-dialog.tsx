import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDcaConcentration, computeDcaAbsorbance, parseStrictFinite } from "../lib/dna-concentration-a260-check-calc";
type Tab = "dca-concentration" | "dca-absorbance";
// Batch 224 hub calculator: every input carries a visible label.
export function DnaConcentrationA260CheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dca-concentration");
  const [absorbance260, setAbsorbance260] = useState("0.8");
  const [dilutionFactor, setDilutionFactor] = useState("10");
  const [concentrationUgPerMl, setConcentrationUgPerMl] = useState("400");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(absorbance260); const v1 = parseStrictFinite(dilutionFactor); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDcaConcentration({ absorbance260: v0, dilutionFactor: v1 }); }, [absorbance260, dilutionFactor]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(concentrationUgPerMl); const v1 = parseStrictFinite(dilutionFactor); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDcaAbsorbance({ concentrationUgPerMl: v0, dilutionFactor: v1 }); }, [concentrationUgPerMl, dilutionFactor]);
  const active = tab === "dca-concentration" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="DNA Concentration from A260"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dca-concentration", "DNA concentration (ug/mL)"], ["dca-absorbance", "A260 absorbance"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dca-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dca-concentration" && <><label className="flex flex-col gap-1 text-xs text-secondary">A260 absorbance<input data-testid="dca-absorbance260" aria-label="A260 absorbance" value={absorbance260} onChange={(e) => setAbsorbance260(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dilution factor<input data-testid="dca-dilutionFactor" aria-label="Dilution factor" value={dilutionFactor} onChange={(e) => setDilutionFactor(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dca-absorbance" && <><label className="flex flex-col gap-1 text-xs text-secondary">DNA concentration (ug/mL)<input data-testid="dca-concentrationUgPerMl" aria-label="DNA concentration (ug/mL)" value={concentrationUgPerMl} onChange={(e) => setConcentrationUgPerMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dilution factor<input data-testid="dca-dilutionFactor" aria-label="Dilution factor" value={dilutionFactor} onChange={(e) => setDilutionFactor(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dca-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dca-output">{tab === "dca-concentration" && r0.ok && `DNA concentration (ug/mL)=${String(Number(r0.concentrationUgPerMl.toPrecision(6)))}`} {tab === "dca-absorbance" && r1.ok && `A260 absorbance=${String(Number(r1.absorbance260.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="dca-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
