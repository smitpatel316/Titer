import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEflHatDose, computeEflHemeNeuroGate, computeEflRenalGate, parseStrictFinite, type EflornithineRegimen } from "../lib/eflornithine-pk-dosing-calc";

type Tab = "efl-hat-dose" | "efl-renal-gate" | "efl-heme-neuro-gate";

export function EflornithinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("efl-hat-dose");
  const [regimen, setRegimen] = useState<EflornithineRegimen>("nect");
  const [weightKg, setWeightKg] = useState("60");
  const [vialG, setVialG] = useState("20");

  const [crcl, setCrcl] = useState("80");
  const [baseInf, setBaseInf] = useState("12000");

  const [anc, setAnc] = useState("2800");
  const [plt, setPlt] = useState("180");
  const [seizures, setSeizures] = useState<"no" | "yes">("no");
  const [hearing, setHearing] = useState<"no" | "yes">("no");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg); const v = parseStrictFinite(vialG);
    if (w === null || v === null) return { ok: false as const, error: "Weight and vial strength must be finite numbers." };
    return computeEflHatDose({ regimen, weightKg: w, vialGrams: v });
  }, [regimen, weightKg, vialG]);

  const renRes = useMemo(() => {
    const c = parseStrictFinite(crcl); const b = parseStrictFinite(baseInf);
    if (c === null || b === null) return { ok: false as const, error: "CrCl and baseline infusion must be finite numbers." };
    return computeEflRenalGate({ crclMlMin: c, baselineInfusionMg: b });
  }, [crcl, baseInf]);

  const hnRes = useMemo(() => {
    const a = parseStrictFinite(anc); const p = parseStrictFinite(plt);
    if (a === null || p === null) return { ok: false as const, error: "ANC and platelets must be finite numbers." };
    return computeEflHemeNeuroGate({ ancCellsPerUl: a, plateletsKPerUl: p, seizuresObserved: seizures, hearingLossObserved: hearing });
  }, [anc, plt, seizures, hearing]);

  const active = tab === "efl-hat-dose" ? doseRes : tab === "efl-renal-gate" ? renRes : hnRes;

  return (
    <Dialog open={open} onClose={onClose} title="Eflornithine (DFMO) Stage-2 HAT PK &amp; Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["efl-hat-dose", "NECT / Mono Dose"], ["efl-renal-gate", "Renal CrCl"], ["efl-heme-neuro-gate", "CBC / Neuro"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`efl-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "efl-hat-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>HAT stage-2 regimen</span><select aria-label="HAT stage-2 regimen" value={regimen} onChange={(e) => setRegimen(e.target.value as EflornithineRegimen)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="nect">NECT (200 mg/kg q12h x7d)</option><option value="mono-adult">Adult mono (100 mg/kg q6h x14d)</option><option value="mono-pediatric">Peds mono (150 mg/kg q6h x14d)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Vial content (g)</span><input aria-label="Vial content (g)" value={vialG} onChange={(e) => setVialG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "efl-renal-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Creatinine clearance (mL/min)</span><input aria-label="Creatinine clearance (mL/min)" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Baseline infusion dose (mg)</span><input aria-label="Baseline infusion dose (mg)" value={baseInf} onChange={(e) => setBaseInf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "efl-heme-neuro-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>ANC (cells/uL)</span><input aria-label="ANC (cells/uL)" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Platelets (k/uL)</span><input aria-label="Platelets (k/uL)" value={plt} onChange={(e) => setPlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Acute seizures observed</span><select aria-label="Acute seizures observed" value={seizures} onChange={(e) => setSeizures(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Hearing loss observed</span><select aria-label="Hearing loss observed" value={hearing} onChange={(e) => setHearing(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="efl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="efl-output">
              {tab === "efl-hat-dose" && doseRes.ok && `Infusion=${doseRes.dosePerInfusionMg.toFixed(0)}mg x ${String(doseRes.totalInfusions)} · Total=${doseRes.cumulativeCourseGrams.toFixed(1)}g · Vials=${String(doseRes.vialsPerCourse)}`}
              {tab === "efl-renal-gate" && renRes.ok && (renRes.doseScalePct === null || renRes.adjustedInfusionMg === null ? `No label renal dose · ${renRes.verdict}` : `Scale=${String(renRes.doseScalePct)}% · Adj=${renRes.adjustedInfusionMg.toFixed(0)}mg · ${renRes.verdict}`)}
              {tab === "efl-heme-neuro-gate" && hnRes.ok && `${hnRes.action} · ${hnRes.rationale}`}
            </div>
            {onCreateTable && <Button data-testid="efl-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
