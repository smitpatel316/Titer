import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFexMealVomitGate, computeFexQtcCsfGate, computeFexTierDose, parseStrictFinite } from "../lib/fexinidazole-pk-dosing-calc";

type Tab = "fex-tier-dose" | "fex-meal-gate" | "fex-qtc-csf-gate";

export function FexinidazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("fex-tier-dose");
  const [weightKg, setWeightKg] = useState("55");
  const [ageY, setAgeY] = useState("24");

  const [solidMeal, setSolidMeal] = useState<"yes" | "no">("yes");
  const [vomited, setVomited] = useState<"no" | "yes">("no");
  const [vomitHrs, setVomitHrs] = useState("1");

  const [qtcf, setQtcf] = useState("420");
  const [csfWbc, setCsfWbc] = useState("25");
  const [hepatic, setHepatic] = useState<"no" | "yes">("no");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg); const a = parseStrictFinite(ageY);
    if (w === null || a === null) return { ok: false as const, error: "Weight and age must be finite numbers." };
    return computeFexTierDose({ weightKg: w, ageYears: a });
  }, [weightKg, ageY]);

  const mealRes = useMemo(() => {
    const h = parseStrictFinite(vomitHrs);
    if (h === null) return { ok: false as const, error: "Hours after dose must be a finite number." };
    return computeFexMealVomitGate({ takenWithSolidMeal: solidMeal, vomitedAfterDose: vomited, hoursAfterDoseVomited: h });
  }, [solidMeal, vomited, vomitHrs]);

  const qtcRes = useMemo(() => {
    const q = parseStrictFinite(qtcf); const c = parseStrictFinite(csfWbc);
    if (q === null || c === null) return { ok: false as const, error: "QTcF and CSF WBC must be finite numbers." };
    return computeFexQtcCsfGate({ qtcfMs: q, csfWbcPerUl: c, hepaticImpairment: hepatic });
  }, [qtcf, csfWbc, hepatic]);

  const active = tab === "fex-tier-dose" ? doseRes : tab === "fex-meal-gate" ? mealRes : qtcRes;

  return (
    <Dialog open={open} onClose={onClose} title="Fexinidazole Oral HAT PK &amp; Safety Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["fex-tier-dose", "10-Day Tier Dose"], ["fex-meal-gate", "Meal / Emesis"], ["fex-qtc-csf-gate", "QTcF / CSF / Hep"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`fex-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "fex-tier-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Patient age (years)</span><input aria-label="Patient age (years)" value={ageY} onChange={(e) => setAgeY(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "fex-meal-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Taken with solid meal</span><select aria-label="Taken with solid meal" value={solidMeal} onChange={(e) => setSolidMeal(e.target.value as "yes" | "no")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Vomited after dose</span><select aria-label="Vomited after dose" value={vomited} onChange={(e) => setVomited(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Hours after dose vomited</span><input aria-label="Hours after dose vomited" value={vomitHrs} onChange={(e) => setVomitHrs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "fex-qtc-csf-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Baseline QTcF (ms)</span><input aria-label="Baseline QTcF (ms)" value={qtcf} onChange={(e) => setQtcf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>CSF WBC (cells/uL)</span><input aria-label="CSF WBC (cells/uL)" value={csfWbc} onChange={(e) => setCsfWbc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Hepatic impairment</span><select aria-label="Hepatic impairment" value={hepatic} onChange={(e) => setHepatic(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="fex-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fex-output">
              {tab === "fex-tier-dose" && doseRes.ok && `Load=${String(doseRes.loadingDailyMg)}mg x4d · Maint=${String(doseRes.maintenanceDailyMg)}mg x6d · Tabs=${String(doseRes.totalTablets600Mg)}`}
              {tab === "fex-meal-gate" && mealRes.ok && `${mealRes.action}`}
              {tab === "fex-qtc-csf-gate" && qtcRes.ok && `${qtcRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="fex-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
