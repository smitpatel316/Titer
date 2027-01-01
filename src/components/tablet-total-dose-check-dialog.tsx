import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTtdTotal, computeTtdStrength, parseStrictFinite } from "../lib/tablet-total-dose-check-calc";
type Tab = "ttd-total" | "ttd-strength";
// Batch 222 hub calculator: every input carries a visible label.
export function TabletTotalDoseCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ttd-total");
  const [tabletCount, setTabletcount] = useState("2");
  const [strengthMgPerTablet, setStrengthmgpertablet] = useState("250");
  const [totalDoseMg, setTotaldosemg] = useState("500");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(tabletCount); const v1 = parseStrictFinite(strengthMgPerTablet); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTtdTotal({ tabletCount: v0, strengthMgPerTablet: v1 }); }, [tabletCount, strengthMgPerTablet]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(totalDoseMg); const v1 = parseStrictFinite(tabletCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeTtdStrength({ totalDoseMg: v0, tabletCount: v1 }); }, [totalDoseMg, tabletCount]);
  const active = tab === "ttd-total" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Tablet Total Dose"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ttd-total", "Total"], ["ttd-strength", "Strength"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ttd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ttd-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Tablets (whole count)<input data-testid="ttd-tabletCount" aria-label="Tablets (whole count)" value={tabletCount} onChange={(e) => setTabletcount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Strength (mg/tablet)<input data-testid="ttd-strengthMgPerTablet" aria-label="Strength (mg/tablet)" value={strengthMgPerTablet} onChange={(e) => setStrengthmgpertablet(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ttd-strength" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total dose (mg)<input data-testid="ttd-totalDoseMg" aria-label="Total dose (mg)" value={totalDoseMg} onChange={(e) => setTotaldosemg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Tablets (whole count)<input data-testid="ttd-tabletCount" aria-label="Tablets (whole count)" value={tabletCount} onChange={(e) => setTabletcount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ttd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ttd-output">{tab === "ttd-total" && r0.ok && `Total dose (mg)=${String(Number(r0.totalDoseMg.toPrecision(6)))}`} {tab === "ttd-strength" && r1.ok && `Strength (mg/tablet)=${String(Number(r1.strengthMgPerTablet.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ttd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
