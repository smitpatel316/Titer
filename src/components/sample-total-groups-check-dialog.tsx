import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStgTotal, computeStgPerGroup, parseStrictFinite } from "../lib/sample-total-groups-check-calc";
type Tab = "stg-total" | "stg-per-group";
// Batch 224 hub calculator: every input carries a visible label.
export function SampleTotalGroupsCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("stg-total");
  const [groupCount, setGroupCount] = useState("4");
  const [perGroupCount, setPerGroupCount] = useState("25");
  const [totalCount, setTotalCount] = useState("100");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(groupCount); const v1 = parseStrictFinite(perGroupCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStgTotal({ groupCount: v0, perGroupCount: v1 }); }, [groupCount, perGroupCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalCount); const v1 = parseStrictFinite(groupCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStgPerGroup({ totalCount: v0, groupCount: v1 }); }, [totalCount, groupCount]);
  const active = tab === "stg-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Sample Total from Groups"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["stg-total", "Total count"], ["stg-per-group", "Count per group"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`stg-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "stg-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Group count<input data-testid="stg-groupCount" aria-label="Group count" value={groupCount} onChange={(e) => setGroupCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Count per group<input data-testid="stg-perGroupCount" aria-label="Count per group" value={perGroupCount} onChange={(e) => setPerGroupCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "stg-per-group" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total count<input data-testid="stg-totalCount" aria-label="Total count" value={totalCount} onChange={(e) => setTotalCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Group count<input data-testid="stg-groupCount" aria-label="Group count" value={groupCount} onChange={(e) => setGroupCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="stg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="stg-output">{tab === "stg-total" && r0.ok && `Total count=${String(Number(r0.totalCount.toPrecision(6)))}`} {tab === "stg-per-group" && r1.ok && `Count per group=${String(Number(r1.perGroupCount.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="stg-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
