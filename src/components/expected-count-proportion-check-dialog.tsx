import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEcpExpected, computeEcpProportion, parseStrictFinite } from "../lib/expected-count-proportion-check-calc";
type Tab = "ecp-expected" | "ecp-proportion";
// Batch 223 hub calculator: every input carries a visible label.
export function ExpectedCountProportionCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ecp-expected");
  const [totalCount, setTotalCount] = useState("200");
  const [proportion, setProportion] = useState("0.25");
  const [expectedCount, setExpectedCount] = useState("50");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalCount); const v1 = parseStrictFinite(proportion); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEcpExpected({ totalCount: v0, proportion: v1 }); }, [totalCount, proportion]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(expectedCount); const v1 = parseStrictFinite(totalCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEcpProportion({ expectedCount: v0, totalCount: v1 }); }, [expectedCount, totalCount]);
  const active = tab === "ecp-expected" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Expected Count from Proportion"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ecp-expected", "Expected count"], ["ecp-proportion", "Proportion"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ecp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ecp-expected" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total count<input data-testid="ecp-totalCount" aria-label="Total count" value={totalCount} onChange={(e) => setTotalCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Proportion<input data-testid="ecp-proportion" aria-label="Proportion" value={proportion} onChange={(e) => setProportion(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ecp-proportion" && <><label className="flex flex-col gap-1 text-xs text-secondary">Expected count<input data-testid="ecp-expectedCount" aria-label="Expected count" value={expectedCount} onChange={(e) => setExpectedCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Total count<input data-testid="ecp-totalCount" aria-label="Total count" value={totalCount} onChange={(e) => setTotalCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ecp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ecp-output">{tab === "ecp-expected" && r0.ok && `Expected count=${String(Number(r0.expectedCount.toPrecision(6)))}`} {tab === "ecp-proportion" && r1.ok && `Proportion=${String(Number(r1.proportion.toPrecision(15)))}`} </div>{onCreateTable && <Button data-testid="ecp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
