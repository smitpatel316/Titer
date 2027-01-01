import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHmeMean, computeHmeValue2, parseStrictFinite } from "../lib/harmonic-mean-check-calc";
type Tab = "hme-mean" | "hme-value2";
// Batch 221 hub calculator: every input carries a visible label.
export function HarmonicMeanCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("hme-mean");
  const [value1, setValue1] = useState("4");
  const [value2, setValue2] = useState("12");
  const [harmonicMean, setHarmonicMean] = useState("6");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(value1); const v1 = parseStrictFinite(value2); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHmeMean({ value1: v0, value2: v1 }); }, [value1, value2]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(harmonicMean); const v1 = parseStrictFinite(value1); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeHmeValue2({ harmonicMean: v0, value1: v1 }); }, [harmonicMean, value1]);
  const active = tab === "hme-mean" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Harmonic Mean (Two Values)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["hme-mean", "Mean"], ["hme-value2", "Value 2"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`hme-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "hme-mean" && <><label className="flex flex-col gap-1 text-xs text-secondary">Value 1<input data-testid="hme-value1" aria-label="Value 1" value={value1} onChange={(e) => setValue1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Value 2<input data-testid="hme-value2" aria-label="Value 2" value={value2} onChange={(e) => setValue2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "hme-value2" && <><label className="flex flex-col gap-1 text-xs text-secondary">Harmonic mean<input data-testid="hme-harmonicMean" aria-label="Harmonic mean" value={harmonicMean} onChange={(e) => setHarmonicMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Value 1<input data-testid="hme-value1" aria-label="Value 1" value={value1} onChange={(e) => setValue1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="hme-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hme-output">{tab === "hme-mean" && r0.ok && `Harmonic mean=${Number(r0.harmonicMean.toPrecision(6))}`} {tab === "hme-value2" && r1.ok && `Value 2=${Number(r1.value2.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="hme-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
