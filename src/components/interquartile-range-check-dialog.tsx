import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIqrValue, computeIqrQ3, parseStrictFinite } from "../lib/interquartile-range-check-calc";
type Tab = "iqr-value" | "iqr-q3";
// Batch 222 hub calculator: every input carries a visible label.
export function InterquartileRangeCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("iqr-value");
  const [firstQuartile, setFirstquartile] = useState("5");
  const [thirdQuartile, setThirdquartile] = useState("9");
  const [interquartileRange, setInterquartilerange] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(firstQuartile); const v1 = parseStrictFinite(thirdQuartile); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIqrValue({ firstQuartile: v0, thirdQuartile: v1 }); }, [firstQuartile, thirdQuartile]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(firstQuartile); const v1 = parseStrictFinite(interquartileRange); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIqrQ3({ firstQuartile: v0, interquartileRange: v1 }); }, [firstQuartile, interquartileRange]);
  const active = tab === "iqr-value" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Interquartile Range (IQR)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["iqr-value", "IQR"], ["iqr-q3", "Q3"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`iqr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "iqr-value" && <><label className="flex flex-col gap-1 text-xs text-secondary">First quartile Q1<input data-testid="iqr-firstQuartile" aria-label="First quartile Q1" value={firstQuartile} onChange={(e) => setFirstquartile(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Third quartile Q3<input data-testid="iqr-thirdQuartile" aria-label="Third quartile Q3" value={thirdQuartile} onChange={(e) => setThirdquartile(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "iqr-q3" && <><label className="flex flex-col gap-1 text-xs text-secondary">First quartile Q1<input data-testid="iqr-firstQuartile" aria-label="First quartile Q1" value={firstQuartile} onChange={(e) => setFirstquartile(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Interquartile range (Q3 - Q1)<input data-testid="iqr-interquartileRange" aria-label="Interquartile range (Q3 - Q1)" value={interquartileRange} onChange={(e) => setInterquartilerange(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="iqr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="iqr-output">{tab === "iqr-value" && r0.ok && `Interquartile range (Q3 - Q1)=${String(Number(r0.interquartileRange.toPrecision(6)))}`} {tab === "iqr-q3" && r1.ok && `Third quartile Q3=${String(Number(r1.thirdQuartile.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="iqr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
