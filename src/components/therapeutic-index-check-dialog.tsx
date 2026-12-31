import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeThiIndex, computeThiEd50, parseStrictFinite } from "../lib/therapeutic-index-check-calc";
type Tab = "thi-index" | "thi-ed50";
// Batch 220 hub calculator: every input carries a visible label.
export function TherapeuticIndexCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("thi-index");
  const [td50, setTd50] = useState("100");
  const [ed50, setEd50] = useState("10");
  const [therapeuticIndex, setTherapeuticIndex] = useState("10");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(td50); const v1 = parseStrictFinite(ed50); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeThiIndex({ td50: v0, ed50: v1 }); }, [td50, ed50]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(td50); const v1 = parseStrictFinite(therapeuticIndex); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeThiEd50({ td50: v0, therapeuticIndex: v1 }); }, [td50, therapeuticIndex]);
  const active = tab === "thi-index" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Therapeutic Index"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "thi-index", "Index"], ["thi-ed50", "ED50"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`thi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "thi-index" && <><label className="flex flex-col gap-1 text-xs text-secondary">TD50<input data-testid="thi-td50" aria-label="TD50" value={td50} onChange={(e) => setTd50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">ED50<input data-testid="thi-ed50" aria-label="ED50" value={ed50} onChange={(e) => setEd50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "thi-ed50" && <><label className="flex flex-col gap-1 text-xs text-secondary">TD50<input data-testid="thi-td50" aria-label="TD50" value={td50} onChange={(e) => setTd50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Therapeutic index<input data-testid="thi-therapeuticIndex" aria-label="Therapeutic index" value={therapeuticIndex} onChange={(e) => setTherapeuticIndex(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="thi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="thi-output">{tab === "thi-index" && r0.ok && `Therapeutic index=${Number(r0.therapeuticIndex.toPrecision(6))}`} {tab === "thi-ed50" && r1.ok && `ED50=${Number(r1.ed50.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="thi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
