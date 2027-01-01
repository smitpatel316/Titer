import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePpcPercent, computePpcTotal, parseStrictFinite } from "../lib/proportion-percent-check-calc";
type Tab = "ppc-percent" | "ppc-total";
// Batch 223 hub calculator: every input carries a visible label.
export function ProportionPercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ppc-percent");
  const [successes, setSuccesses] = useState("45");
  const [totalCount, setTotalCount] = useState("60");
  const [percent, setPercent] = useState("75");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(successes); const v1 = parseStrictFinite(totalCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePpcPercent({ successes: v0, totalCount: v1 }); }, [successes, totalCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(successes); const v1 = parseStrictFinite(percent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePpcTotal({ successes: v0, percent: v1 }); }, [successes, percent]);
  const active = tab === "ppc-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Proportion Percent"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ppc-percent", "Percent (%)"], ["ppc-total", "Total count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ppc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ppc-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Successes<input data-testid="ppc-successes" aria-label="Successes" value={successes} onChange={(e) => setSuccesses(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Total count<input data-testid="ppc-totalCount" aria-label="Total count" value={totalCount} onChange={(e) => setTotalCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ppc-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Successes<input data-testid="ppc-successes" aria-label="Successes" value={successes} onChange={(e) => setSuccesses(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Percent (%)<input data-testid="ppc-percent" aria-label="Percent (%)" value={percent} onChange={(e) => setPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ppc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ppc-output">{tab === "ppc-percent" && r0.ok && `Percent (%)=${String(Number(r0.percent.toPrecision(6)))}`} {tab === "ppc-total" && r1.ok && `Total count=${String(Number(r1.totalCount.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ppc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
