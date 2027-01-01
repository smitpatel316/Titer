import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePihPercent, computePihTreated, parseStrictFinite } from "../lib/percent-inhibition-check-calc";
type Tab = "pih-percent" | "pih-treated";
// Batch 221 hub calculator: every input carries a visible label.
export function PercentInhibitionCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pih-percent");
  const [controlSignal, setControlSignal] = useState("100");
  const [treatedSignal, setTreatedSignal] = useState("25");
  const [inhibitionPercent, setInhibitionPercent] = useState("75");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(controlSignal); const v1 = parseStrictFinite(treatedSignal); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePihPercent({ controlSignal: v0, treatedSignal: v1 }); }, [controlSignal, treatedSignal]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(controlSignal); const v1 = parseStrictFinite(inhibitionPercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePihTreated({ controlSignal: v0, inhibitionPercent: v1 }); }, [controlSignal, inhibitionPercent]);
  const active = tab === "pih-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Percent Inhibition"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pih-percent", "Inhibition"], ["pih-treated", "Treated signal"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pih-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pih-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Control signal<input data-testid="pih-controlSignal" aria-label="Control signal" value={controlSignal} onChange={(e) => setControlSignal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Treated signal<input data-testid="pih-treatedSignal" aria-label="Treated signal" value={treatedSignal} onChange={(e) => setTreatedSignal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "pih-treated" && <><label className="flex flex-col gap-1 text-xs text-secondary">Control signal<input data-testid="pih-controlSignal" aria-label="Control signal" value={controlSignal} onChange={(e) => setControlSignal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Inhibition (%)<input data-testid="pih-inhibitionPercent" aria-label="Inhibition (%)" value={inhibitionPercent} onChange={(e) => setInhibitionPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="pih-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pih-output">{tab === "pih-percent" && r0.ok && `Inhibition (%)=${Number(r0.inhibitionPercent.toPrecision(6))}`} {tab === "pih-treated" && r1.ok && `Treated signal=${Number(r1.treatedSignal.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="pih-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
