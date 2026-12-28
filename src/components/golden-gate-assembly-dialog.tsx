// Golden Gate Multi-Part Assembly Dialog (Roadmap D4-126).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGgCycleEfficiencyPlan,
  computeGgMultipartStoichiometry,
  computeGgReactionMasterMix,
  parseStrictFinite,
} from "../lib/golden-gate-assembly-calc";

export function GoldenGateAssemblyDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"multipart-stoichiometry" | "reaction-master-mix" | "cycle-efficiency-plan">("multipart-stoichiometry");
  const [fmol, setFmol] = useState("50");
  const [rxnVol, setRxnVol] = useState("20");
  const [parts, setParts] = useState("5");

  const stoichRes = useMemo(() => {
    const f = parseStrictFinite(fmol);
    return f === null
      ? { ok: false as const, error: "Target fmol must be finite." }
      : computeGgMultipartStoichiometry({ backboneBp: 4000, backboneConcNgUl: 100, targetFmol: f, insertRatio: 2, insertBps: [800, 1200, 600], insertConcsNgUl: [50, 60, 40] });
  }, [fmol]);

  const mixRes = useMemo(() => {
    const v = parseStrictFinite(rxnVol);
    return v === null
      ? { ok: false as const, error: "Rxn volume must be finite." }
      : computeGgReactionMasterMix({ enzymeName: "BsaI-HFv2", reactionVolUl: v, totalDnaVolUl: 5, replicates: 2, overagePct: 10 });
  }, [rxnVol]);

  const cycRes = useMemo(() => {
    const m = parseStrictFinite(parts);
    return m === null
      ? { ok: false as const, error: "Part count must be finite." }
      : computeGgCycleEfficiencyPlan({ partCount: m, enzymeName: "BsaI-HFv2" });
  }, [parts]);

  const active = tab === "multipart-stoichiometry" ? stoichRes : tab === "reaction-master-mix" ? mixRes : cycRes;

  return (
    <Dialog open={open} onClose={onClose} title="Golden Gate Multi-Part Assembly Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="gga-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Golden Gate tools">
          {([["multipart-stoichiometry", "Stoichiometry"], ["reaction-master-mix", "Master Mix"], ["cycle-efficiency-plan", "Cycling Plan"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`gga-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "multipart-stoichiometry" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Target backbone fmol</span><input data-testid="gga-fmol" value={fmol} onChange={(e) => setFmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "reaction-master-mix" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Reaction volume (µL)</span><input value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "cycle-efficiency-plan" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Total fragments (2–30)</span><input data-testid="gga-parts" value={parts} onChange={(e) => setParts(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="gga-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gga-output">
            {tab === "multipart-stoichiometry" && stoichRes.ok && <span>{stoichRes.parts.length} parts | DNA vol={stoichRes.totalDnaVolUl.toFixed(2)} µL</span>}
            {tab === "reaction-master-mix" && mixRes.ok && <span>H2O={mixRes.waterUl.toFixed(1)} µL | ×{mixRes.scaleFactor.toFixed(2)}</span>}
            {tab === "cycle-efficiency-plan" && cycRes.ok && <span>{cycRes.cycles} cycles | Fidelity={cycRes.predictedFidelityPct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
