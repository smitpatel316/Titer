import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSdfFactor, computeSdfInitial, parseStrictFinite } from "../lib/sample-dilution-factor-check-calc";
type Tab = "sdf-factor" | "sdf-initial";
// Batch 223 hub calculator: every input carries a visible label.
export function SampleDilutionFactorCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sdf-factor");
  const [finalVolumeMl, setFinalVolumeMl] = useState("50");
  const [initialVolumeMl, setInitialVolumeMl] = useState("5");
  const [dilutionFactor, setDilutionFactor] = useState("10");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(finalVolumeMl); const v1 = parseStrictFinite(initialVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSdfFactor({ finalVolumeMl: v0, initialVolumeMl: v1 }); }, [finalVolumeMl, initialVolumeMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(finalVolumeMl); const v1 = parseStrictFinite(dilutionFactor); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSdfInitial({ finalVolumeMl: v0, dilutionFactor: v1 }); }, [finalVolumeMl, dilutionFactor]);
  const active = tab === "sdf-factor" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Sample Dilution Factor"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["sdf-factor", "Dilution factor"], ["sdf-initial", "Initial volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sdf-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sdf-factor" && <><label className="flex flex-col gap-1 text-xs text-secondary">Final volume (mL)<input data-testid="sdf-finalVolumeMl" aria-label="Final volume (mL)" value={finalVolumeMl} onChange={(e) => setFinalVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Initial volume (mL)<input data-testid="sdf-initialVolumeMl" aria-label="Initial volume (mL)" value={initialVolumeMl} onChange={(e) => setInitialVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "sdf-initial" && <><label className="flex flex-col gap-1 text-xs text-secondary">Final volume (mL)<input data-testid="sdf-finalVolumeMl" aria-label="Final volume (mL)" value={finalVolumeMl} onChange={(e) => setFinalVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dilution factor<input data-testid="sdf-dilutionFactor" aria-label="Dilution factor" value={dilutionFactor} onChange={(e) => setDilutionFactor(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="sdf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sdf-output">{tab === "sdf-factor" && r0.ok && `Dilution factor=${String(Number(r0.dilutionFactor.toPrecision(6)))}`} {tab === "sdf-initial" && r1.ok && `Initial volume (mL)=${String(Number(r1.initialVolumeMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="sdf-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
