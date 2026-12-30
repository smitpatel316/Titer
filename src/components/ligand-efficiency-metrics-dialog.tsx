// Ligand Efficiency Metrics Dialog (Roadmap D4-209).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFitQualityFq, computeLeBeSeiMetrics, computeLleLipeLelp, parseStrictFinite } from "../lib/ligand-efficiency-metrics-calc";

export function LigandEfficiencyMetricsDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"le-be-sei-metrics" | "lle-lipe-lelp" | "fit-quality-fq">("le-be-sei-metrics");
  const [pic, setPic] = useState("7.5");
  const [clogp, setClogp] = useState("2.8");
  const [ha, setHa] = useState("25");

  const leRes = useMemo(() => {
    const p = parseStrictFinite(pic);
    return p === null ? { ok: false as const, error: "pIC50 must be finite." } : computeLeBeSeiMetrics({ pIc50: p, heavyAtoms: 25, mwDa: 350, tpsaA2: 75 });
  }, [pic]);
  const lleRes = useMemo(() => {
    const c = parseStrictFinite(clogp);
    return c === null ? { ok: false as const, error: "cLogP must be finite." } : computeLleLipeLelp({ pIc50: 7.5, clogP: c, heavyAtoms: 25 });
  }, [clogp]);
  const fqRes = useMemo(() => {
    const h = parseStrictFinite(ha);
    return h === null ? { ok: false as const, error: "Heavy atoms must be finite." } : computeFitQualityFq({ pIc50: 7.5, heavyAtoms: h });
  }, [ha]);
  const active = tab === "le-be-sei-metrics" ? leRes : tab === "lle-lipe-lelp" ? lleRes : fqRes;

  return (
    <Dialog open={open} onClose={onClose} title="Ligand Efficiency (LE, BEI, SEI, LLE, FQ)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="le-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Ligand efficiency calculators">
          {([["le-be-sei-metrics", "LE / BEI / SEI"], ["lle-lipe-lelp", "LLE / LELP"], ["fit-quality-fq", "Fit Quality"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`le-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "le-be-sei-metrics" && <label className="flex flex-col gap-1 text-secondary"><span>pIC50</span><input data-testid="le-pic" value={pic} onChange={(e) => setPic(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "lle-lipe-lelp" && <label className="flex flex-col gap-1 text-secondary"><span>cLogP</span><input value={clogp} onChange={(e) => setClogp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "fit-quality-fq" && <label className="flex flex-col gap-1 text-secondary"><span>Heavy atoms (HA)</span><input value={ha} onChange={(e) => setHa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="le-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="le-output">
            {tab === "le-be-sei-metrics" && leRes.ok && <span>LE={leRes.le.toFixed(2)}</span>}
            {tab === "lle-lipe-lelp" && lleRes.ok && <span>LLE={lleRes.lle.toFixed(2)}</span>}
            {tab === "fit-quality-fq" && fqRes.ok && <span>FQ={fqRes.fq.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
