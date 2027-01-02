import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSrrSlope, computeSrrRise, parseStrictFinite } from "../lib/slope-rise-run-check-calc";
type Tab = "srr-slope" | "srr-rise";
// Batch 226 hub calculator: every input carries a visible label.
export function SlopeRiseRunCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("srr-slope");
  const [riseValue, setRiseValue] = useState("6");
  const [runValue, setRunValue] = useState("3");
  const [slopeValue, setSlopeValue] = useState("2");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(riseValue); const v1 = parseStrictFinite(runValue); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSrrSlope({ riseValue: v0, runValue: v1 }); }, [riseValue, runValue]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(slopeValue); const v1 = parseStrictFinite(runValue); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSrrRise({ slopeValue: v0, runValue: v1 }); }, [slopeValue, runValue]);
  const active = tab === "srr-slope" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Slope from Rise and Run"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["srr-slope", "Slope"], ["srr-rise", "Rise (y change)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`srr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "srr-slope" && <><label className="flex flex-col gap-1 text-xs text-secondary">Rise (y change)<input data-testid="srr-riseValue" aria-label="Rise (y change)" value={riseValue} onChange={(e) => setRiseValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Run (x change)<input data-testid="srr-runValue" aria-label="Run (x change)" value={runValue} onChange={(e) => setRunValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "srr-rise" && <><label className="flex flex-col gap-1 text-xs text-secondary">Slope<input data-testid="srr-slopeValue" aria-label="Slope" value={slopeValue} onChange={(e) => setSlopeValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Run (x change)<input data-testid="srr-runValue" aria-label="Run (x change)" value={runValue} onChange={(e) => setRunValue(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="srr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="srr-output">{tab === "srr-slope" && r0.ok && `Slope=${(Number.isInteger(r0.slopeValue) ? String(r0.slopeValue) : String(Number(r0.slopeValue.toPrecision(6))))}`} {tab === "srr-rise" && r1.ok && `Rise (y change)=${(Number.isInteger(r1.riseValue) ? String(r1.riseValue) : String(Number(r1.riseValue.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="srr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
