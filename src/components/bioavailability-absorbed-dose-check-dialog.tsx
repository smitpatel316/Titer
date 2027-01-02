import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBioAbsorbed, computeBioPercent, parseStrictFinite } from "../lib/bioavailability-absorbed-dose-check-calc";
type Tab = "bav-absorbed" | "bav-percent";
// Batch 227 hub calculator: every input carries a visible label.
export function BioavailabilityAbsorbedDoseCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bav-absorbed");
  const [administeredDoseMg, setAdministeredDoseMg] = useState("200");
  const [bioavailabilityPercent, setBioavailabilityPercent] = useState("75");
  const [absorbedDoseMg, setAbsorbedDoseMg] = useState("150");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(administeredDoseMg); const v1 = parseStrictFinite(bioavailabilityPercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBioAbsorbed({ administeredDoseMg: v0, bioavailabilityPercent: v1 }); }, [administeredDoseMg, bioavailabilityPercent]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(absorbedDoseMg); const v1 = parseStrictFinite(administeredDoseMg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBioPercent({ absorbedDoseMg: v0, administeredDoseMg: v1 }); }, [absorbedDoseMg, administeredDoseMg]);
  const active = tab === "bav-absorbed" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Bioavailability Absorbed Dose"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bav-absorbed", "Absorbed dose (mg)"], ["bav-percent", "Bioavailability (%)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bav-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bav-absorbed" && <><label className="flex flex-col gap-1 text-xs text-secondary">Administered dose (mg)<input data-testid="bav-administeredDoseMg" aria-label="Administered dose (mg)" value={administeredDoseMg} onChange={(e) => setAdministeredDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Bioavailability (%)<input data-testid="bav-bioavailabilityPercent" aria-label="Bioavailability (%)" value={bioavailabilityPercent} onChange={(e) => setBioavailabilityPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "bav-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Absorbed dose (mg)<input data-testid="bav-absorbedDoseMg" aria-label="Absorbed dose (mg)" value={absorbedDoseMg} onChange={(e) => setAbsorbedDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Administered dose (mg)<input data-testid="bav-administeredDoseMg" aria-label="Administered dose (mg)" value={administeredDoseMg} onChange={(e) => setAdministeredDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="bav-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bav-output">{tab === "bav-absorbed" && r0.ok && `Absorbed dose (mg)=${String(Number(r0.absorbedDoseMg.toPrecision(6)))}`} {tab === "bav-percent" && r1.ok && `Bioavailability (%)=${String(Number(r1.bioavailabilityPercent.toPrecision(15)))}`} </div>{onCreateTable && <Button data-testid="bav-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
