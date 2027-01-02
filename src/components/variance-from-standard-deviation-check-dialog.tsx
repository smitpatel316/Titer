import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVsdVariance, computeVsdSd, parseStrictFinite } from "../lib/variance-from-standard-deviation-check-calc";
type Tab = "vsd-variance" | "vsd-sd";
// Batch 227 hub calculator: every input carries a visible label.
export function VarianceFromStandardDeviationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("vsd-variance");
  const [standardDeviation, setStandardDeviation] = useState("4");
  const [varianceValue, setVarianceValue] = useState("16");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(standardDeviation); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVsdVariance({ standardDeviation: v0 }); }, [standardDeviation]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(varianceValue); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVsdSd({ varianceValue: v0 }); }, [varianceValue]);
  const active = tab === "vsd-variance" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Variance from Standard Deviation"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["vsd-variance", "Variance"], ["vsd-sd", "Standard deviation"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`vsd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "vsd-variance" && <><label className="flex flex-col gap-1 text-xs text-secondary">Standard deviation<input data-testid="vsd-standardDeviation" aria-label="Standard deviation" value={standardDeviation} onChange={(e) => setStandardDeviation(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "vsd-sd" && <><label className="flex flex-col gap-1 text-xs text-secondary">Variance<input data-testid="vsd-varianceValue" aria-label="Variance" value={varianceValue} onChange={(e) => setVarianceValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="vsd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vsd-output">{tab === "vsd-variance" && r0.ok && `Variance=${String(Number(r0.varianceValue.toPrecision(6)))}`} {tab === "vsd-sd" && r1.ok && `Standard deviation=${String(Number(r1.standardDeviation.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="vsd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
