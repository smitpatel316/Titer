import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePlmMass, computePlmVolume, parseStrictFinite } from "../lib/protein-loading-mass-check-calc";
type Tab = "plm-mass" | "plm-volume";
// Batch 222 hub calculator: every input carries a visible label.
export function ProteinLoadingMassCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("plm-mass");
  const [concentrationMgPerMl, setConcentrationmgperml] = useState("2");
  const [volumeUl, setVolumeul] = useState("15");
  const [massUg, setMassug] = useState("30");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(concentrationMgPerMl); const v1 = parseStrictFinite(volumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePlmMass({ concentrationMgPerMl: v0, volumeUl: v1 }); }, [concentrationMgPerMl, volumeUl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(massUg); const v1 = parseStrictFinite(concentrationMgPerMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePlmVolume({ massUg: v0, concentrationMgPerMl: v1 }); }, [massUg, concentrationMgPerMl]);
  const active = tab === "plm-mass" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Protein Loading Mass"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["plm-mass", "Mass"], ["plm-volume", "Volume"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`plm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "plm-mass" && <><label className="flex flex-col gap-1 text-xs text-secondary">Concentration (mg/mL)<input data-testid="plm-concentrationMgPerMl" aria-label="Concentration (mg/mL)" value={concentrationMgPerMl} onChange={(e) => setConcentrationmgperml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume (uL)<input data-testid="plm-volumeUl" aria-label="Volume (uL)" value={volumeUl} onChange={(e) => setVolumeul(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "plm-volume" && <><label className="flex flex-col gap-1 text-xs text-secondary">Protein mass (ug)<input data-testid="plm-massUg" aria-label="Protein mass (ug)" value={massUg} onChange={(e) => setMassug(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Concentration (mg/mL)<input data-testid="plm-concentrationMgPerMl" aria-label="Concentration (mg/mL)" value={concentrationMgPerMl} onChange={(e) => setConcentrationmgperml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="plm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="plm-output">{tab === "plm-mass" && r0.ok && `Protein mass (ug)=${String(Number(r0.massUg.toPrecision(6)))}`} {tab === "plm-volume" && r1.ok && `Volume (uL)=${String(Number(r1.volumeUl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="plm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
