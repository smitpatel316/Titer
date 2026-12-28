// Target Engagement Receptor Occupancy PK/PD Dialog (Roadmap D4-147).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBiomarkerImaxShift, computeCavgToRoTarget, computeFreeDrugRo, parseStrictFinite } from "../lib/target-engagement-ro-pk-calc";

export function TargetEngagementRoPkDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"free-drug-ro" | "cavg-to-ro-target" | "biomarker-imax-shift">("free-drug-ro");
  const [cu, setCu] = useState("45");
  const [roTgt, setRoTgt] = useState("90");
  const [conc, setConc] = useState("30");

  const roRes = useMemo(() => {
    const c = parseStrictFinite(cu);
    return c === null ? { ok: false as const, error: "Conc must be finite." } : computeFreeDrugRo({ freeConcNm: c, kdNm: 5 });
  }, [cu]);
  const cavgRes = useMemo(() => {
    const r = parseStrictFinite(roTgt);
    return r === null ? { ok: false as const, error: "RO% must be finite." } : computeCavgToRoTarget({ targetRoPct: r, kdNm: 5, fuPlasma: 0.1 });
  }, [roTgt]);
  const bmRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    return c === null ? { ok: false as const, error: "Conc must be finite." } : computeBiomarkerImaxShift({ concNm: c, ic50Nm: 10 });
  }, [conc]);
  const active = tab === "free-drug-ro" ? roRes : tab === "cavg-to-ro-target" ? cavgRes : bmRes;

  return (
    <Dialog open={open} onClose={onClose} title="Target Engagement Receptor Occupancy (RO)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ro-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Target engagement calculators">
          {([["free-drug-ro", "Free-Drug RO"], ["cavg-to-ro-target", "Cavg for RO"], ["biomarker-imax-shift", "Biomarker Imax"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ro-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "free-drug-ro" && <label className="flex flex-col gap-1 text-secondary"><span>Free drug C_u (nM)</span><input data-testid="ro-cu" value={cu} onChange={(e) => setCu(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "cavg-to-ro-target" && <label className="flex flex-col gap-1 text-secondary"><span>Target RO (%)</span><input value={roTgt} onChange={(e) => setRoTgt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "biomarker-imax-shift" && <label className="flex flex-col gap-1 text-secondary"><span>Inhibitor conc (nM)</span><input value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="ro-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ro-output">
            {tab === "free-drug-ro" && roRes.ok && <span>RO={roRes.roPct.toFixed(1)}%</span>}
            {tab === "cavg-to-ro-target" && cavgRes.ok && <span>C_total={cavgRes.ctotalTargetNm.toFixed(0)} nM</span>}
            {tab === "biomarker-imax-shift" && bmRes.ok && <span>Inhib={bmRes.inhibitionPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}