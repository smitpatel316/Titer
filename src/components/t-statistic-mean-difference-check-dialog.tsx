import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTsmStatistic, computeTsmDifference, parseStrictFinite } from "../lib/t-statistic-mean-difference-check-calc";
type Tab = "tsm-statistic" | "tsm-difference";
// Batch 225 hub calculator: every input carries a visible label.
export function TStatisticMeanDifferenceCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tsm-statistic");
  const [meanDifference, setMeanDifference] = useState("2");
  const [standardError, setStandardError] = useState("0.5");
  const [tStatistic, setTStatistic] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(meanDifference); const v1 = parseStrictFinite(standardError); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTsmStatistic({ meanDifference: v0, standardError: v1 }); }, [meanDifference, standardError]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(tStatistic); const v1 = parseStrictFinite(standardError); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTsmDifference({ tStatistic: v0, standardError: v1 }); }, [tStatistic, standardError]);
  const active = tab === "tsm-statistic" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="T Statistic from Mean Difference"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tsm-statistic", "T statistic"], ["tsm-difference", "Mean difference"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tsm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tsm-statistic" && <><label className="flex flex-col gap-1 text-xs text-secondary">Mean difference<input data-testid="tsm-meanDifference" aria-label="Mean difference" value={meanDifference} onChange={(e) => setMeanDifference(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Standard error<input data-testid="tsm-standardError" aria-label="Standard error" value={standardError} onChange={(e) => setStandardError(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "tsm-difference" && <><label className="flex flex-col gap-1 text-xs text-secondary">T statistic<input data-testid="tsm-tStatistic" aria-label="T statistic" value={tStatistic} onChange={(e) => setTStatistic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Standard error<input data-testid="tsm-standardError" aria-label="Standard error" value={standardError} onChange={(e) => setStandardError(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="tsm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tsm-output">{tab === "tsm-statistic" && r0.ok && `T statistic=${String(Number(r0.tStatistic.toPrecision(6)))}`} {tab === "tsm-difference" && r1.ok && `Mean difference=${String(Number(r1.meanDifference.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="tsm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
