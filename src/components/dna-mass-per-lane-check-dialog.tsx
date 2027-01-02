import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDmlMass, computeDmlConcentration, parseStrictFinite } from "../lib/dna-mass-per-lane-check-calc";
type Tab = "dml-mass" | "dml-concentration";
// Batch 226 hub calculator: every input carries a visible label.
export function DnaMassPerLaneCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dml-mass");
  const [dnaConcentrationNgPerUl, setDnaConcentrationNgPerUl] = useState("50");
  const [loadingVolumeUl, setLoadingVolumeUl] = useState("10");
  const [dnaMassNg, setDnaMassNg] = useState("500");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(dnaConcentrationNgPerUl); const v1 = parseStrictFinite(loadingVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDmlMass({ dnaConcentrationNgPerUl: v0, loadingVolumeUl: v1 }); }, [dnaConcentrationNgPerUl, loadingVolumeUl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(dnaMassNg); const v1 = parseStrictFinite(loadingVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDmlConcentration({ dnaMassNg: v0, loadingVolumeUl: v1 }); }, [dnaMassNg, loadingVolumeUl]);
  const active = tab === "dml-mass" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="DNA Mass per Lane"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dml-mass", "DNA mass per lane (ng)"], ["dml-concentration", "DNA concentration (ng/uL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dml-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dml-mass" && <><label className="flex flex-col gap-1 text-xs text-secondary">DNA concentration (ng/uL)<input data-testid="dml-dnaConcentrationNgPerUl" aria-label="DNA concentration (ng/uL)" value={dnaConcentrationNgPerUl} onChange={(e) => setDnaConcentrationNgPerUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Loading volume (uL)<input data-testid="dml-loadingVolumeUl" aria-label="Loading volume (uL)" value={loadingVolumeUl} onChange={(e) => setLoadingVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dml-concentration" && <><label className="flex flex-col gap-1 text-xs text-secondary">DNA mass per lane (ng)<input data-testid="dml-dnaMassNg" aria-label="DNA mass per lane (ng)" value={dnaMassNg} onChange={(e) => setDnaMassNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Loading volume (uL)<input data-testid="dml-loadingVolumeUl" aria-label="Loading volume (uL)" value={loadingVolumeUl} onChange={(e) => setLoadingVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dml-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dml-output">{tab === "dml-mass" && r0.ok && `DNA mass per lane (ng)=${(Number.isInteger(r0.dnaMassNg) ? String(r0.dnaMassNg) : String(Number(r0.dnaMassNg.toPrecision(6))))}`} {tab === "dml-concentration" && r1.ok && `DNA concentration (ng/uL)=${(Number.isInteger(r1.dnaConcentrationNgPerUl) ? String(r1.dnaConcentrationNgPerUl) : String(Number(r1.dnaConcentrationNgPerUl.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="dml-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
