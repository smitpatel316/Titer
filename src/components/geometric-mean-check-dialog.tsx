import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGmeMean, computeGmeValue2, parseStrictFinite } from "../lib/geometric-mean-check-calc";
type Tab = "gme-mean" | "gme-value2";
// Batch 221 hub calculator: every input carries a visible label.
export function GeometricMeanCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gme-mean");
  const [value1, setValue1] = useState("4");
  const [value2, setValue2] = useState("9");
  const [geometricMean, setGeometricMean] = useState("6");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(value1); const v1 = parseStrictFinite(value2); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGmeMean({ value1: v0, value2: v1 }); }, [value1, value2]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(geometricMean); const v1 = parseStrictFinite(value1); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGmeValue2({ geometricMean: v0, value1: v1 }); }, [geometricMean, value1]);
  const active = tab === "gme-mean" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Geometric Mean (Two Values)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gme-mean", "Mean"], ["gme-value2", "Value 2"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gme-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gme-mean" && <><label className="flex flex-col gap-1 text-xs text-secondary">Value 1<input data-testid="gme-value1" aria-label="Value 1" value={value1} onChange={(e) => setValue1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Value 2<input data-testid="gme-value2" aria-label="Value 2" value={value2} onChange={(e) => setValue2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "gme-value2" && <><label className="flex flex-col gap-1 text-xs text-secondary">Geometric mean<input data-testid="gme-geometricMean" aria-label="Geometric mean" value={geometricMean} onChange={(e) => setGeometricMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Value 1<input data-testid="gme-value1" aria-label="Value 1" value={value1} onChange={(e) => setValue1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="gme-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gme-output">{tab === "gme-mean" && r0.ok && `Geometric mean=${Number(r0.geometricMean.toPrecision(6))}`} {tab === "gme-value2" && r1.ok && `Value 2=${Number(r1.value2.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="gme-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
