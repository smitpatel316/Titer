import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCvvCv, computeCvvSem, parseStrictFinite } from "../lib/coefficient-variation-check-calc";
type Tab = "cvv-cv" | "cvv-sem";
// Batch 218 hub calculator: every input carries a visible label.
export function CoefficientVariationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cvv-cv");
  const [mean, setMean] = useState("100"); const [sd, setSd] = useState("5"); const [n, setN] = useState("25");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(mean); const v1 = parseStrictFinite(sd); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCvvCv({ mean: v0, sd: v1 }); }, [mean, sd]); const r1 = useMemo(() => { const v0 = parseStrictFinite(sd); const v1 = parseStrictFinite(n); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCvvSem({ sd: v0, n: v1 }); }, [sd, n]);
  const active = tab === "cvv-cv" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Coefficient of Variation & SEM"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cvv-cv", "CV"], ["cvv-sem", "SEM"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cvv-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cvv-cv" && <><label className="flex flex-col gap-1 text-xs text-secondary">Mean<input data-testid="cvv-mean" aria-label="Mean" value={mean} onChange={(e) => setMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">SD<input data-testid="cvv-sd" aria-label="SD" value={sd} onChange={(e) => setSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>} {tab === "cvv-sem" && <><label className="flex flex-col gap-1 text-xs text-secondary">SD<input data-testid="cvv-sd" aria-label="SD" value={sd} onChange={(e) => setSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample size n<input data-testid="cvv-n" aria-label="Sample size n" value={n} onChange={(e) => setN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cvv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cvv-output">{tab === "cvv-cv" && r0.ok && `CV=${r0.cvPct.toFixed(2)}% · ${r0.status}`} {tab === "cvv-sem" && r1.ok && `SEM=${r1.sem.toFixed(3)} CI95half=${r1.ci95HalfWidth.toFixed(3)}${r1.warning ? ` · ${r1.warning}` : ""}`} </div>{onCreateTable && <Button data-testid="cvv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
