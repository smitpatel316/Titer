// Pediatric BSA Oncology, Calvert & Maturation Dialog (Roadmap D4-129).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBsaOncologyDose,
  computeCalvertCarboplatin,
  computePediatricMaturation,
  parseStrictFinite,
} from "../lib/pediatric-bsa-dosing-calc";

export function PediatricBsaDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"bsa-oncology-dose" | "calvert-carboplatin" | "pediatric-maturation">("bsa-oncology-dose");
  const [wt, setWt] = useState("70");
  const [gfr, setGfr] = useState("90");
  const [pma, setPma] = useState("48");

  const bsaRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null ? { ok: false as const, error: "Weight must be finite." } : computeBsaOncologyDose({ heightCm: 175, weightKg: w, doseMgM2: 100 });
  }, [wt]);

  const calRes = useMemo(() => {
    const g = parseStrictFinite(gfr);
    return g === null ? { ok: false as const, error: "GFR must be finite." } : computeCalvertCarboplatin({ targetAuc: 5, gfrMlMin: g, maxGfrCap: 125 });
  }, [gfr]);

  const pedRes = useMemo(() => {
    const p = parseStrictFinite(pma);
    return p === null ? { ok: false as const, error: "PMA must be finite." } : computePediatricMaturation({ adultCl: 10, childWeightKg: 10, pmaWeeks: p });
  }, [pma]);

  const active = tab === "bsa-oncology-dose" ? bsaRes : tab === "calvert-carboplatin" ? calRes : pedRes;

  return (
    <Dialog open={open} onClose={onClose} title="Pediatric BSA, Calvert & Maturation Dosing" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="pbd-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="BSA & pediatric dosing">
          {([["bsa-oncology-dose", "BSA Dose"], ["calvert-carboplatin", "Calvert AUC"], ["pediatric-maturation", "Maturation CL"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`pbd-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "bsa-oncology-dose" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input data-testid="pbd-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "calvert-carboplatin" && (
          <label className="flex flex-col gap-1 text-secondary"><span>GFR (mL/min)</span><input value={gfr} onChange={(e) => setGfr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "pediatric-maturation" && (
          <label className="flex flex-col gap-1 text-secondary"><span>PMA (weeks)</span><input value={pma} onChange={(e) => setPma(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pbd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pbd-output">
            {tab === "bsa-oncology-dose" && bsaRes.ok && <span>BSA={bsaRes.bsaMostellerM2.toFixed(2)} m² | Dose={bsaRes.doseMg.toFixed(1)} mg</span>}
            {tab === "calvert-carboplatin" && calRes.ok && <span>Carboplatin={calRes.carboplatinDoseMg.toFixed(0)} mg (GFR={calRes.cappedGfr.toFixed(0)})</span>}
            {tab === "pediatric-maturation" && pedRes.ok && <span>CL_ped={pedRes.predictedCl.toFixed(2)} | MF={pedRes.maturationFactor.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
