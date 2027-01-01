import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePrkPercent, computePrkCountBelow, parseStrictFinite } from "../lib/percentile-rank-percent-check-calc";
type Tab = "prk-percent" | "prk-count-below";
// Batch 225 hub calculator: every input carries a visible label.
export function PercentileRankPercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("prk-percent");
  const [countBelow, setCountBelow] = useState("45");
  const [totalCount, setTotalCount] = useState("60");
  const [percentileRankPercent, setPercentileRankPercent] = useState("75");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(countBelow); const v1 = parseStrictFinite(totalCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePrkPercent({ countBelow: v0, totalCount: v1 }); }, [countBelow, totalCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(percentileRankPercent); const v1 = parseStrictFinite(totalCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePrkCountBelow({ percentileRankPercent: v0, totalCount: v1 }); }, [percentileRankPercent, totalCount]);
  const active = tab === "prk-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Percentile Rank Percent"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["prk-percent", "Percentile rank (%)"], ["prk-count-below", "Count below"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`prk-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "prk-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Count below<input data-testid="prk-countBelow" aria-label="Count below" value={countBelow} onChange={(e) => setCountBelow(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Total count<input data-testid="prk-totalCount" aria-label="Total count" value={totalCount} onChange={(e) => setTotalCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "prk-count-below" && <><label className="flex flex-col gap-1 text-xs text-secondary">Percentile rank (%)<input data-testid="prk-percentileRankPercent" aria-label="Percentile rank (%)" value={percentileRankPercent} onChange={(e) => setPercentileRankPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Total count<input data-testid="prk-totalCount" aria-label="Total count" value={totalCount} onChange={(e) => setTotalCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="prk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="prk-output">{tab === "prk-percent" && r0.ok && `Percentile rank (%)=${String(Number(r0.percentileRankPercent.toPrecision(15)))}`} {tab === "prk-count-below" && r1.ok && `Count below=${String(Number(r1.countBelow.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="prk-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
