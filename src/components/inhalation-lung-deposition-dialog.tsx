// Inhalation Aerosol Deposition Dialog (Roadmap D4-137).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDeliveredLungDose, computeMmadGsdFpf, computePulmonarySystemicRatio, parseStrictFinite } from "../lib/inhalation-lung-deposition-calc";

export function InhalationLungDepositionDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"mmad-gsd-fpf" | "delivered-lung-dose" | "pulmonary-systemic-ratio">("mmad-gsd-fpf");
  const [gsd, setGsd] = useState("2.0");
  const [dose, setDose] = useState("200");
  const [aucLung, setAucLung] = useState("500");

  const fpfRes = useMemo(() => {
    const g = parseStrictFinite(gsd);
    return g === null ? { ok: false as const, error: "GSD must be finite." } : computeMmadGsdFpf({ mmadUm: 3.2, gsd: g });
  }, [gsd]);
  const dldRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    return d === null ? { ok: false as const, error: "Dose must be finite." } : computeDeliveredLungDose({ emittedDoseUg: d, fpfPct: 65, bodyWeightKg: 70 });
  }, [dose]);
  const psrRes = useMemo(() => {
    const a = parseStrictFinite(aucLung);
    return a === null ? { ok: false as const, error: "AUC must be finite." } : computePulmonarySystemicRatio({ aucLung: a, aucPlasma: 25, fuLung: 0.2, fuPlasma: 0.1 });
  }, [aucLung]);
  const active = tab === "mmad-gsd-fpf" ? fpfRes : tab === "delivered-lung-dose" ? dldRes : psrRes;

  return (
    <Dialog open={open} onClose={onClose} title="Inhalation Aerosol Deposition & Lung Targeting" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="inh-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Inhalation calculators">
          {([["mmad-gsd-fpf", "MMAD / FPF"], ["delivered-lung-dose", "Lung Dose"], ["pulmonary-systemic-ratio", "Kp,uu,lung"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`inh-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "mmad-gsd-fpf" && <label className="flex flex-col gap-1 text-secondary"><span>GSD (&gt; 1)</span><input data-testid="inh-gsd" value={gsd} onChange={(e) => setGsd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "delivered-lung-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Emitted dose (µg)</span><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "pulmonary-systemic-ratio" && <label className="flex flex-col gap-1 text-secondary"><span>Lung AUC</span><input value={aucLung} onChange={(e) => setAucLung(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="inh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="inh-output">
            {tab === "mmad-gsd-fpf" && fpfRes.ok && <span>FPF={fpfRes.fpfLt5Pct.toFixed(1)}%</span>}
            {tab === "delivered-lung-dose" && dldRes.ok && <span>FPD={dldRes.fineParticleDoseUg.toFixed(0)} µg</span>}
            {tab === "pulmonary-systemic-ratio" && psrRes.ok && <span>Kp,uu={psrRes.kpUuLung.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
