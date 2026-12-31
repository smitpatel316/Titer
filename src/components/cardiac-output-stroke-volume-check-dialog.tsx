import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCosOutput, computeCosStroke, parseStrictFinite } from "../lib/cardiac-output-stroke-volume-check-calc";
type Tab = "cos-output" | "cos-stroke";
// Batch 220 hub calculator: every input carries a visible label.
export function CardiacOutputStrokeVolumeCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cos-output");
  const [strokeVolumeMl, setStrokeVolumeMl] = useState("70");
  const [heartRateBpm, setHeartRateBpm] = useState("72");
  const [cardiacOutputLMin, setCardiacOutputLMin] = useState("5.04");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(strokeVolumeMl); const v1 = parseStrictFinite(heartRateBpm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCosOutput({ strokeVolumeMl: v0, heartRateBpm: v1 }); }, [strokeVolumeMl, heartRateBpm]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(cardiacOutputLMin); const v1 = parseStrictFinite(heartRateBpm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCosStroke({ cardiacOutputLMin: v0, heartRateBpm: v1 }); }, [cardiacOutputLMin, heartRateBpm]);
  const active = tab === "cos-output" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Cardiac Output & Stroke Volume"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "cos-output", "Cardiac Output"], ["cos-stroke", "Stroke Volume"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cos-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cos-output" && <><label className="flex flex-col gap-1 text-xs text-secondary">Stroke volume (mL)<input data-testid="cos-strokeVolumeMl" aria-label="Stroke volume (mL)" value={strokeVolumeMl} onChange={(e) => setStrokeVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Heart rate (bpm)<input data-testid="cos-heartRateBpm" aria-label="Heart rate (bpm)" value={heartRateBpm} onChange={(e) => setHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cos-stroke" && <><label className="flex flex-col gap-1 text-xs text-secondary">Cardiac output (L/min)<input data-testid="cos-cardiacOutputLMin" aria-label="Cardiac output (L/min)" value={cardiacOutputLMin} onChange={(e) => setCardiacOutputLMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Heart rate (bpm)<input data-testid="cos-heartRateBpm" aria-label="Heart rate (bpm)" value={heartRateBpm} onChange={(e) => setHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cos-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cos-output">{tab === "cos-output" && r0.ok && `Cardiac output (L/min)=${Number(r0.cardiacOutputLMin.toPrecision(6))}`} {tab === "cos-stroke" && r1.ok && `Stroke volume (mL)=${Number(r1.strokeVolumeMl.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="cos-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
