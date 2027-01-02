import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTtsTotal, computeTtsCount, parseStrictFinite } from "../lib/tablet-total-strength-check-calc";
type Tab = "tts-total" | "tts-count";
// Batch 227 hub calculator: every input carries a visible label.
export function TabletTotalStrengthCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tts-total");
  const [tabletCount, setTabletCount] = useState("30");
  const [strengthPerTabletMg, setStrengthPerTabletMg] = useState("500");
  const [totalStrengthMg, setTotalStrengthMg] = useState("15000");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(tabletCount); const v1 = parseStrictFinite(strengthPerTabletMg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTtsTotal({ tabletCount: v0, strengthPerTabletMg: v1 }); }, [tabletCount, strengthPerTabletMg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalStrengthMg); const v1 = parseStrictFinite(strengthPerTabletMg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTtsCount({ totalStrengthMg: v0, strengthPerTabletMg: v1 }); }, [totalStrengthMg, strengthPerTabletMg]);
  const active = tab === "tts-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Tablet Total Strength"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tts-total", "Total strength (mg)"], ["tts-count", "Tablet count"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tts-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tts-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Tablet count<input data-testid="tts-tabletCount" aria-label="Tablet count" value={tabletCount} onChange={(e) => setTabletCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Strength per tablet (mg)<input data-testid="tts-strengthPerTabletMg" aria-label="Strength per tablet (mg)" value={strengthPerTabletMg} onChange={(e) => setStrengthPerTabletMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "tts-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total strength (mg)<input data-testid="tts-totalStrengthMg" aria-label="Total strength (mg)" value={totalStrengthMg} onChange={(e) => setTotalStrengthMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Strength per tablet (mg)<input data-testid="tts-strengthPerTabletMg" aria-label="Strength per tablet (mg)" value={strengthPerTabletMg} onChange={(e) => setStrengthPerTabletMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="tts-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tts-output">{tab === "tts-total" && r0.ok && `Total strength (mg)=${String(Number(r0.totalStrengthMg.toPrecision(6)))}`} {tab === "tts-count" && r1.ok && `Tablet count=${String(r1.tabletCount)}`} </div>{onCreateTable && <Button data-testid="tts-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
