import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePtrRatio, computePtrTrough, parseStrictFinite } from "../lib/peak-trough-ratio-check-calc";
type Tab = "ptr-ratio" | "ptr-trough";
// Batch 224 hub calculator: every input carries a visible label.
export function PeakTroughRatioCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ptr-ratio");
  const [peakConcentration, setPeakConcentration] = useState("40");
  const [troughConcentration, setTroughConcentration] = useState("10");
  const [ratio, setRatio] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(peakConcentration); const v1 = parseStrictFinite(troughConcentration); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePtrRatio({ peakConcentration: v0, troughConcentration: v1 }); }, [peakConcentration, troughConcentration]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(peakConcentration); const v1 = parseStrictFinite(ratio); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePtrTrough({ peakConcentration: v0, ratio: v1 }); }, [peakConcentration, ratio]);
  const active = tab === "ptr-ratio" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Peak / Trough Ratio"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ptr-ratio", "Peak/trough ratio"], ["ptr-trough", "Trough concentration"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ptr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ptr-ratio" && <><label className="flex flex-col gap-1 text-xs text-secondary">Peak concentration<input data-testid="ptr-peakConcentration" aria-label="Peak concentration" value={peakConcentration} onChange={(e) => setPeakConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Trough concentration<input data-testid="ptr-troughConcentration" aria-label="Trough concentration" value={troughConcentration} onChange={(e) => setTroughConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ptr-trough" && <><label className="flex flex-col gap-1 text-xs text-secondary">Peak concentration<input data-testid="ptr-peakConcentration" aria-label="Peak concentration" value={peakConcentration} onChange={(e) => setPeakConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Peak/trough ratio<input data-testid="ptr-ratio" aria-label="Peak/trough ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ptr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ptr-output">{tab === "ptr-ratio" && r0.ok && `Peak/trough ratio=${String(Number(r0.ratio.toPrecision(6)))}`} {tab === "ptr-trough" && r1.ok && `Trough concentration=${String(Number(r1.troughConcentration.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ptr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
