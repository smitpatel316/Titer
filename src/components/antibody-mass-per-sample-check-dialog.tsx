import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAmsMass, computeAmsVolume, parseStrictFinite } from "../lib/antibody-mass-per-sample-check-calc";
type Tab = "ams-mass" | "ams-volume";
// Batch 226 hub calculator: every input carries a visible label.
export function AntibodyMassPerSampleCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ams-mass");
  const [antibodyConcentrationUgPerMl, setAntibodyConcentrationUgPerMl] = useState("20");
  const [sampleVolumeMl, setSampleVolumeMl] = useState("0.5");
  const [antibodyMassUg, setAntibodyMassUg] = useState("10");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(antibodyConcentrationUgPerMl); const v1 = parseStrictFinite(sampleVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAmsMass({ antibodyConcentrationUgPerMl: v0, sampleVolumeMl: v1 }); }, [antibodyConcentrationUgPerMl, sampleVolumeMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(antibodyMassUg); const v1 = parseStrictFinite(antibodyConcentrationUgPerMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAmsVolume({ antibodyMassUg: v0, antibodyConcentrationUgPerMl: v1 }); }, [antibodyMassUg, antibodyConcentrationUgPerMl]);
  const active = tab === "ams-mass" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Antibody Mass per Sample"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ams-mass", "Antibody mass per sample (ug)"], ["ams-volume", "Sample volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ams-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ams-mass" && <><label className="flex flex-col gap-1 text-xs text-secondary">Antibody concentration (ug/mL)<input data-testid="ams-antibodyConcentrationUgPerMl" aria-label="Antibody concentration (ug/mL)" value={antibodyConcentrationUgPerMl} onChange={(e) => setAntibodyConcentrationUgPerMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample volume (mL)<input data-testid="ams-sampleVolumeMl" aria-label="Sample volume (mL)" value={sampleVolumeMl} onChange={(e) => setSampleVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ams-volume" && <><label className="flex flex-col gap-1 text-xs text-secondary">Antibody mass per sample (ug)<input data-testid="ams-antibodyMassUg" aria-label="Antibody mass per sample (ug)" value={antibodyMassUg} onChange={(e) => setAntibodyMassUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Antibody concentration (ug/mL)<input data-testid="ams-antibodyConcentrationUgPerMl" aria-label="Antibody concentration (ug/mL)" value={antibodyConcentrationUgPerMl} onChange={(e) => setAntibodyConcentrationUgPerMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ams-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ams-output">{tab === "ams-mass" && r0.ok && `Antibody mass per sample (ug)=${String(Number(r0.antibodyMassUg.toPrecision(6)))}`} {tab === "ams-volume" && r1.ok && `Sample volume (mL)=${String(Number(r1.sampleVolumeMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ams-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
