import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeShiIndex, computeShiHr, parseStrictFinite } from "../lib/shock-index-check-calc";
type Tab = "shi-index" | "shi-hr";
// Batch 221 hub calculator: every input carries a visible label.
export function ShockIndexCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("shi-index");
  const [heartRateBpm, setHeartRateBpm] = useState("90");
  const [systolicBpMmHg, setSystolicBpMmHg] = useState("120");
  const [shockIndex, setShockIndex] = useState("0.75");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(heartRateBpm); const v1 = parseStrictFinite(systolicBpMmHg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeShiIndex({ heartRateBpm: v0, systolicBpMmHg: v1 }); }, [heartRateBpm, systolicBpMmHg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(shockIndex); const v1 = parseStrictFinite(systolicBpMmHg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeShiHr({ shockIndex: v0, systolicBpMmHg: v1 }); }, [shockIndex, systolicBpMmHg]);
  const active = tab === "shi-index" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Shock Index"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["shi-index", "Index"], ["shi-hr", "Heart rate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`shi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "shi-index" && <><label className="flex flex-col gap-1 text-xs text-secondary">Heart rate (bpm)<input data-testid="shi-heartRateBpm" aria-label="Heart rate (bpm)" value={heartRateBpm} onChange={(e) => setHeartRateBpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Systolic BP (mmHg)<input data-testid="shi-systolicBpMmHg" aria-label="Systolic BP (mmHg)" value={systolicBpMmHg} onChange={(e) => setSystolicBpMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "shi-hr" && <><label className="flex flex-col gap-1 text-xs text-secondary">Shock index<input data-testid="shi-shockIndex" aria-label="Shock index" value={shockIndex} onChange={(e) => setShockIndex(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Systolic BP (mmHg)<input data-testid="shi-systolicBpMmHg" aria-label="Systolic BP (mmHg)" value={systolicBpMmHg} onChange={(e) => setSystolicBpMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="shi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="shi-output">{tab === "shi-index" && r0.ok && `Shock index=${Number(r0.shockIndex.toPrecision(6))}`} {tab === "shi-hr" && r1.ok && `Heart rate (bpm)=${Number(r1.heartRateBpm.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="shi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
