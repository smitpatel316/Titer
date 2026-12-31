import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePerError, computePerTrue, parseStrictFinite } from "../lib/percent-error-check-calc";
type Tab = "per-error" | "per-true";
// Batch 220 hub calculator: every input carries a visible label.
export function PercentErrorCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("per-error");
  const [experimentalValue, setExperimentalValue] = useState("95");
  const [trueValue, setTrueValue] = useState("100");
  const [percentError, setPercentError] = useState("-5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(experimentalValue); const v1 = parseStrictFinite(trueValue); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePerError({ experimentalValue: v0, trueValue: v1 }); }, [experimentalValue, trueValue]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(experimentalValue); const v1 = parseStrictFinite(percentError); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePerTrue({ experimentalValue: v0, percentError: v1 }); }, [experimentalValue, percentError]);
  const active = tab === "per-error" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Percent Error (Signed)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "per-error", "Percent Error"], ["per-true", "True Value"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`per-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "per-error" && <><label className="flex flex-col gap-1 text-xs text-secondary">Experimental value<input data-testid="per-experimentalValue" aria-label="Experimental value" value={experimentalValue} onChange={(e) => setExperimentalValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">True value<input data-testid="per-trueValue" aria-label="True value" value={trueValue} onChange={(e) => setTrueValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "per-true" && <><label className="flex flex-col gap-1 text-xs text-secondary">Experimental value<input data-testid="per-experimentalValue" aria-label="Experimental value" value={experimentalValue} onChange={(e) => setExperimentalValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Signed percent error (%)<input data-testid="per-percentError" aria-label="Signed percent error (%)" value={percentError} onChange={(e) => setPercentError(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="per-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="per-output">{tab === "per-error" && r0.ok && `Percent error (%)=${Number(r0.percentError.toPrecision(6))}`} {tab === "per-true" && r1.ok && `True value=${Number(r1.trueValue.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="per-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
