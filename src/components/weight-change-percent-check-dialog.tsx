import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWcpPercent, computeWcpFinal, parseStrictFinite } from "../lib/weight-change-percent-check-calc";
type Tab = "wcp-percent" | "wcp-final";
// Batch 221 hub calculator: every input carries a visible label.
export function WeightChangePercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("wcp-percent");
  const [initialWeightKg, setInitialWeightKg] = useState("80");
  const [finalWeightKg, setFinalWeightKg] = useState("76");
  const [changePercent, setChangePercent] = useState("-5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(initialWeightKg); const v1 = parseStrictFinite(finalWeightKg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWcpPercent({ initialWeightKg: v0, finalWeightKg: v1 }); }, [initialWeightKg, finalWeightKg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(initialWeightKg); const v1 = parseStrictFinite(changePercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWcpFinal({ initialWeightKg: v0, changePercent: v1 }); }, [initialWeightKg, changePercent]);
  const active = tab === "wcp-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Weight Change (%)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["wcp-percent", "Percent change"], ["wcp-final", "Final weight"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`wcp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "wcp-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Initial weight (kg)<input data-testid="wcp-initialWeightKg" aria-label="Initial weight (kg)" value={initialWeightKg} onChange={(e) => setInitialWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Final weight (kg)<input data-testid="wcp-finalWeightKg" aria-label="Final weight (kg)" value={finalWeightKg} onChange={(e) => setFinalWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "wcp-final" && <><label className="flex flex-col gap-1 text-xs text-secondary">Initial weight (kg)<input data-testid="wcp-initialWeightKg" aria-label="Initial weight (kg)" value={initialWeightKg} onChange={(e) => setInitialWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Weight change (%)<input data-testid="wcp-changePercent" aria-label="Weight change (%)" value={changePercent} onChange={(e) => setChangePercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="wcp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wcp-output">{tab === "wcp-percent" && r0.ok && `Weight change (%)=${Number(r0.changePercent.toPrecision(6))}`} {tab === "wcp-final" && r1.ok && `Final weight (kg)=${Number(r1.finalWeightKg.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="wcp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
