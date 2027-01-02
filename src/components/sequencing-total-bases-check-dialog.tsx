import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStbTotal, computeStbCount, parseStrictFinite } from "../lib/sequencing-total-bases-check-calc";
type Tab = "stb-total" | "stb-count";
// Batch 227 hub calculator: every input carries a visible label.
export function SequencingTotalBasesCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("stb-total");
  const [readCount, setReadCount] = useState("1000000");
  const [readLengthBp, setReadLengthBp] = useState("150");
  const [totalBases, setTotalBases] = useState("150000000");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(readCount); const v1 = parseStrictFinite(readLengthBp); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStbTotal({ readCount: v0, readLengthBp: v1 }); }, [readCount, readLengthBp]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalBases); const v1 = parseStrictFinite(readLengthBp); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeStbCount({ totalBases: v0, readLengthBp: v1 }); }, [totalBases, readLengthBp]);
  const active = tab === "stb-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Sequencing Total Bases"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["stb-total", "Total bases"], ["stb-count", "Read count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`stb-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "stb-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Read count<input data-testid="stb-readCount" aria-label="Read count" value={readCount} onChange={(e) => setReadCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Read length (bp)<input data-testid="stb-readLengthBp" aria-label="Read length (bp)" value={readLengthBp} onChange={(e) => setReadLengthBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "stb-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total bases<input data-testid="stb-totalBases" aria-label="Total bases" value={totalBases} onChange={(e) => setTotalBases(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Read length (bp)<input data-testid="stb-readLengthBp" aria-label="Read length (bp)" value={readLengthBp} onChange={(e) => setReadLengthBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="stb-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="stb-output">{tab === "stb-total" && r0.ok && `Total bases=${String(r0.totalBases)}`} {tab === "stb-count" && r1.ok && `Read count=${String(r1.readCount)}`} </div>{onCreateTable && <Button data-testid="stb-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
