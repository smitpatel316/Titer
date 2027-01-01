import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDavAmount, computeDavConcentration, parseStrictFinite } from "../lib/drug-amount-per-vial-check-calc";
type Tab = "dav-amount" | "dav-concentration";
// Batch 225 hub calculator: every input carries a visible label.
export function DrugAmountPerVialCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dav-amount");
  const [concentrationMgPerMl, setConcentrationMgPerMl] = useState("10");
  const [vialVolumeMl, setVialVolumeMl] = useState("20");
  const [drugAmountMg, setDrugAmountMg] = useState("200");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(concentrationMgPerMl); const v1 = parseStrictFinite(vialVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDavAmount({ concentrationMgPerMl: v0, vialVolumeMl: v1 }); }, [concentrationMgPerMl, vialVolumeMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(drugAmountMg); const v1 = parseStrictFinite(vialVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDavConcentration({ drugAmountMg: v0, vialVolumeMl: v1 }); }, [drugAmountMg, vialVolumeMl]);
  const active = tab === "dav-amount" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Drug Amount per Vial"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dav-amount", "Drug amount per vial (mg)"], ["dav-concentration", "Concentration (mg/mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dav-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dav-amount" && <><label className="flex flex-col gap-1 text-xs text-secondary">Concentration (mg/mL)<input data-testid="dav-concentrationMgPerMl" aria-label="Concentration (mg/mL)" value={concentrationMgPerMl} onChange={(e) => setConcentrationMgPerMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Vial volume (mL)<input data-testid="dav-vialVolumeMl" aria-label="Vial volume (mL)" value={vialVolumeMl} onChange={(e) => setVialVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dav-concentration" && <><label className="flex flex-col gap-1 text-xs text-secondary">Drug amount per vial (mg)<input data-testid="dav-drugAmountMg" aria-label="Drug amount per vial (mg)" value={drugAmountMg} onChange={(e) => setDrugAmountMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Vial volume (mL)<input data-testid="dav-vialVolumeMl" aria-label="Vial volume (mL)" value={vialVolumeMl} onChange={(e) => setVialVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dav-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dav-output">{tab === "dav-amount" && r0.ok && `Drug amount per vial (mg)=${String(Number(r0.drugAmountMg.toPrecision(6)))}`} {tab === "dav-concentration" && r1.ok && `Concentration (mg/mL)=${String(Number(r1.concentrationMgPerMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="dav-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
