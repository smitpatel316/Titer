import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePrcPercent, computePrcRemaining, parseStrictFinite } from "../lib/percent-remaining-check-calc";
type Tab = "prc-percent" | "prc-remaining";
// Batch 223 hub calculator: every input carries a visible label.
export function PercentRemainingCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("prc-percent");
  const [remainingAmount, setRemainingAmount] = useState("30");
  const [initialAmount, setInitialAmount] = useState("200");
  const [percentRemaining, setPercentRemaining] = useState("15");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(remainingAmount); const v1 = parseStrictFinite(initialAmount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePrcPercent({ remainingAmount: v0, initialAmount: v1 }); }, [remainingAmount, initialAmount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(percentRemaining); const v1 = parseStrictFinite(initialAmount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePrcRemaining({ percentRemaining: v0, initialAmount: v1 }); }, [percentRemaining, initialAmount]);
  const active = tab === "prc-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Percent Remaining"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["prc-percent", "Percent remaining (%)"], ["prc-remaining", "Remaining amount"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`prc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "prc-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Remaining amount<input data-testid="prc-remainingAmount" aria-label="Remaining amount" value={remainingAmount} onChange={(e) => setRemainingAmount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Initial amount<input data-testid="prc-initialAmount" aria-label="Initial amount" value={initialAmount} onChange={(e) => setInitialAmount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "prc-remaining" && <><label className="flex flex-col gap-1 text-xs text-secondary">Percent remaining (%)<input data-testid="prc-percentRemaining" aria-label="Percent remaining (%)" value={percentRemaining} onChange={(e) => setPercentRemaining(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Initial amount<input data-testid="prc-initialAmount" aria-label="Initial amount" value={initialAmount} onChange={(e) => setInitialAmount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="prc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="prc-output">{tab === "prc-percent" && r0.ok && `Percent remaining (%)=${String(Number(r0.percentRemaining.toPrecision(15)))}`} {tab === "prc-remaining" && r1.ok && `Remaining amount=${String(Number(r1.remainingAmount.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="prc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
