import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBcrRatio, computeBcrBun, parseStrictFinite } from "../lib/bun-creatinine-ratio-check-calc";
type Tab = "bcr-ratio" | "bcr-bun";
// Batch 221 hub calculator: every input carries a visible label.
export function BunCreatinineRatioCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bcr-ratio");
  const [bunMgDl, setBunMgDl] = useState("20");
  const [creatinineMgDl, setCreatinineMgDl] = useState("1");
  const [ratio, setRatio] = useState("20");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(bunMgDl); const v1 = parseStrictFinite(creatinineMgDl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBcrRatio({ bunMgDl: v0, creatinineMgDl: v1 }); }, [bunMgDl, creatinineMgDl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ratio); const v1 = parseStrictFinite(creatinineMgDl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBcrBun({ ratio: v0, creatinineMgDl: v1 }); }, [ratio, creatinineMgDl]);
  const active = tab === "bcr-ratio" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="BUN/Creatinine Ratio"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bcr-ratio", "Ratio"], ["bcr-bun", "BUN"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bcr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bcr-ratio" && <><label className="flex flex-col gap-1 text-xs text-secondary">BUN (mg/dL)<input data-testid="bcr-bunMgDl" aria-label="BUN (mg/dL)" value={bunMgDl} onChange={(e) => setBunMgDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Creatinine (mg/dL)<input data-testid="bcr-creatinineMgDl" aria-label="Creatinine (mg/dL)" value={creatinineMgDl} onChange={(e) => setCreatinineMgDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "bcr-bun" && <><label className="flex flex-col gap-1 text-xs text-secondary">BUN/Creatinine ratio<input data-testid="bcr-ratio" aria-label="BUN/Creatinine ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Creatinine (mg/dL)<input data-testid="bcr-creatinineMgDl" aria-label="Creatinine (mg/dL)" value={creatinineMgDl} onChange={(e) => setCreatinineMgDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="bcr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bcr-output">{tab === "bcr-ratio" && r0.ok && `BUN/Creatinine ratio=${Number(r0.ratio.toPrecision(6))}`} {tab === "bcr-bun" && r1.ok && `BUN (mg/dL)=${Number(r1.bunMgDl.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="bcr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
