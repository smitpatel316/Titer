import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBavPercent, computeBavOralAuc, parseStrictFinite } from "../lib/bioavailability-percent-check-calc";
type Tab = "bav-percent" | "bav-oral-auc";
// Batch 224 hub calculator: every input carries a visible label.
export function BioavailabilityPercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bav-percent");
  const [oralAuc, setOralAuc] = useState("80");
  const [intravenousAuc, setIntravenousAuc] = useState("100");
  const [percent, setPercent] = useState("80");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(oralAuc); const v1 = parseStrictFinite(intravenousAuc); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBavPercent({ oralAuc: v0, intravenousAuc: v1 }); }, [oralAuc, intravenousAuc]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(percent); const v1 = parseStrictFinite(intravenousAuc); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBavOralAuc({ percent: v0, intravenousAuc: v1 }); }, [percent, intravenousAuc]);
  const active = tab === "bav-percent" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Bioavailability Percent"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bav-percent", "Bioavailability (%)"], ["bav-oral-auc", "Oral AUC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bav-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bav-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Oral AUC<input data-testid="bav-oralAuc" aria-label="Oral AUC" value={oralAuc} onChange={(e) => setOralAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Intravenous AUC<input data-testid="bav-intravenousAuc" aria-label="Intravenous AUC" value={intravenousAuc} onChange={(e) => setIntravenousAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "bav-oral-auc" && <><label className="flex flex-col gap-1 text-xs text-secondary">Bioavailability (%)<input data-testid="bav-percent" aria-label="Bioavailability (%)" value={percent} onChange={(e) => setPercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Intravenous AUC<input data-testid="bav-intravenousAuc" aria-label="Intravenous AUC" value={intravenousAuc} onChange={(e) => setIntravenousAuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="bav-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bav-output">{tab === "bav-percent" && r0.ok && `Bioavailability (%)=${String(Number(r0.percent.toPrecision(6)))}`} {tab === "bav-oral-auc" && r1.ok && `Oral AUC=${String(Number(r1.oralAuc.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="bav-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
