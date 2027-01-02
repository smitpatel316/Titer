import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSurOnchoGate, computeSurRenalGate, computeSurStage1Dose, parseStrictFinite } from "../lib/suramin-pk-dosing-calc";

type Tab = "sur-stage1-dose" | "sur-renal-gate" | "sur-oncho-gate";

export function SuraminPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sur-stage1-dose");
  const [weightKg, setWeightKg] = useState("65");
  const [patientGroup, setPatientGroup] = useState<"adult" | "pediatric">("adult");
  const [vialStrength, setVialStrength] = useState("1000");

  const [proteinGrade, setProteinGrade] = useState<"none" | "trace" | "1plus" | "2plus" | "3plus">("none");
  const [casts, setCasts] = useState<"no" | "yes">("no");
  const [scr, setScr] = useState("0.9");

  const [onchoEndemic, setOnchoEndemic] = useState<"no" | "yes">("no");
  const [ivmCleared, setIvmCleared] = useState<"yes" | "no">("yes");
  const [visualChanges, setVisualChanges] = useState<"no" | "yes">("no");
  const [cortisol, setCortisol] = useState("14");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg); const v = parseStrictFinite(vialStrength);
    if (w === null || v === null) return { ok: false as const, error: "Weight and vial strength must be finite numbers." };
    return computeSurStage1Dose({ weightKg: w, patientGroup, vialStrengthMg: v });
  }, [weightKg, patientGroup, vialStrength]);

  const renalRes = useMemo(() => {
    const s = parseStrictFinite(scr);
    if (s === null) return { ok: false as const, error: "Serum creatinine must be a finite number." };
    return computeSurRenalGate({ urineProteinGrade: proteinGrade, cellularCastsPresent: casts, serumCreatinineMgDl: s });
  }, [proteinGrade, casts, scr]);

  const onchoRes = useMemo(() => {
    const c = parseStrictFinite(cortisol);
    if (c === null) return { ok: false as const, error: "Morning cortisol must be a finite number." };
    return computeSurOnchoGate({ onchoEndemic, ivermectinCleared: ivmCleared, visualChanges, morningCortisolUgDl: c });
  }, [onchoEndemic, ivmCleared, visualChanges, cortisol]);

  const active = tab === "sur-stage1-dose" ? doseRes : tab === "sur-renal-gate" ? renalRes : onchoRes;

  return (
    <Dialog open={open} onClose={onClose} title="Suramin Stage-1 HAT PK &amp; Safety Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["sur-stage1-dose", "Stage-1 Dose"], ["sur-renal-gate", "Renal Gate"], ["sur-oncho-gate", "Oncho/Adrenal"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`sur-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "sur-stage1-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Patient group</span><select aria-label="Patient group" value={patientGroup} onChange={(e) => setPatientGroup(e.target.value as "adult" | "pediatric")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult</option><option value="pediatric">Pediatric</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Vial strength (mg)</span><input aria-label="Vial strength (mg)" value={vialStrength} onChange={(e) => setVialStrength(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "sur-renal-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Pre-dose urine proteinuria grade</span><select aria-label="Pre-dose urine proteinuria grade" value={proteinGrade} onChange={(e) => setProteinGrade(e.target.value as "none" | "trace" | "1plus" | "2plus" | "3plus")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="trace">Trace</option><option value="1plus">1+</option><option value="2plus">2+</option><option value="3plus">3+</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cellular casts present</span><select aria-label="Cellular casts present" value={casts} onChange={(e) => setCasts(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Serum creatinine (mg/dL)</span><input aria-label="Serum creatinine (mg/dL)" value={scr} onChange={(e) => setScr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "sur-oncho-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Onchocerciasis co-endemic</span><select aria-label="Onchocerciasis co-endemic" value={onchoEndemic} onChange={(e) => setOnchoEndemic(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ivermectin pre-cleared</span><select aria-label="Ivermectin pre-cleared" value={ivmCleared} onChange={(e) => setIvmCleared(e.target.value as "yes" | "no")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Visual changes</span><select aria-label="Visual changes" value={visualChanges} onChange={(e) => setVisualChanges(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Morning serum cortisol (ug/dL)</span><input aria-label="Morning serum cortisol (ug/dL)" value={cortisol} onChange={(e) => setCortisol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="sur-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sur-output">
              {tab === "sur-stage1-dose" && doseRes.ok && `Test=${doseRes.testDoseMg.toFixed(1)}mg · Weekly=${doseRes.weeklyDoseCappedMg.toFixed(1)}mg x ${String(doseRes.weeklyDoseCount)} · Vials=${String(doseRes.vialsPerCourse)}`}
              {tab === "sur-renal-gate" && renalRes.ok && `${renalRes.action} (${String(renalRes.doseModifierPct)}%)`}
              {tab === "sur-oncho-gate" && onchoRes.ok && `${onchoRes.action} · Mazzotti=${onchoRes.mazzottiRisk}`}
            </div>
            {onCreateTable && <Button data-testid="sur-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
