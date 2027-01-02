import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEpdExposure, computeEpdAuc, parseStrictFinite } from "../lib/exposure-per-dose-check-calc";
type Tab = "epd-exposure" | "epd-auc";
// Batch 226 hub calculator: every input carries a visible label.
export function ExposurePerDoseCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("epd-exposure");
  const [aucMgHourPerL, setAucMgHourPerL] = useState("120");
  const [doseMg, setDoseMg] = useState("30");
  const [exposurePerDoseHourPerL, setExposurePerDoseHourPerL] = useState("4");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(aucMgHourPerL); const v1 = parseStrictFinite(doseMg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEpdExposure({ aucMgHourPerL: v0, doseMg: v1 }); }, [aucMgHourPerL, doseMg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(exposurePerDoseHourPerL); const v1 = parseStrictFinite(doseMg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEpdAuc({ exposurePerDoseHourPerL: v0, doseMg: v1 }); }, [exposurePerDoseHourPerL, doseMg]);
  const active = tab === "epd-exposure" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Exposure per Dose"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["epd-exposure", "Exposure per dose (h/L)"], ["epd-auc", "AUC (mg*h/L)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`epd-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "epd-exposure" && <><label className="flex flex-col gap-1 text-xs text-secondary">AUC (mg*h/L)<input data-testid="epd-aucMgHourPerL" aria-label="AUC (mg*h/L)" value={aucMgHourPerL} onChange={(e) => setAucMgHourPerL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dose (mg)<input data-testid="epd-doseMg" aria-label="Dose (mg)" value={doseMg} onChange={(e) => setDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "epd-auc" && <><label className="flex flex-col gap-1 text-xs text-secondary">Exposure per dose (h/L)<input data-testid="epd-exposurePerDoseHourPerL" aria-label="Exposure per dose (h/L)" value={exposurePerDoseHourPerL} onChange={(e) => setExposurePerDoseHourPerL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Dose (mg)<input data-testid="epd-doseMg" aria-label="Dose (mg)" value={doseMg} onChange={(e) => setDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="epd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="epd-output">{tab === "epd-exposure" && r0.ok && `Exposure per dose (h/L)=${(Number.isInteger(r0.exposurePerDoseHourPerL) ? String(r0.exposurePerDoseHourPerL) : String(Number(r0.exposurePerDoseHourPerL.toPrecision(6))))}`} {tab === "epd-auc" && r1.ok && `AUC (mg*h/L)=${(Number.isInteger(r1.aucMgHourPerL) ? String(r1.aucMgHourPerL) : String(Number(r1.aucMgHourPerL.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="epd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
