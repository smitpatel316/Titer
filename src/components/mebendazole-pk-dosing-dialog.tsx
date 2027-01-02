import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMbzFoodDdiGate, computeMbzHemeHepGate, computeMbzIndicationDose, parseStrictFinite, type MebendazoleIndication } from "../lib/mebendazole-pk-dosing-calc";

type Tab = "mbz-indication-dose" | "mbz-food-ddi-gate" | "mbz-heme-hep-gate";

export function MebendazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("mbz-indication-dose");
  const [indication, setIndication] = useState<MebendazoleIndication>("trichuriasis");
  const [weightKg, setWeightKg] = useState("70");
  const [tabletStrength, setTabletStrength] = useState("100");

  const [mealType, setMealType] = useState<"fasted" | "high-fat">("fasted");
  const [metro, setMetro] = useState<"no" | "yes">("no");
  const [cypMod, setCypMod] = useState<"none" | "cimetidine" | "enzyme-inducer">("none");

  const [altUln, setAltUln] = useState("1.2");
  const [anc, setAnc] = useState("3200");
  const [weeks, setWeeks] = useState("4");

  const doseRes = useMemo(() => {
    const tabMg = parseStrictFinite(tabletStrength);
    if (tabMg === null) return { ok: false as const, error: "Tablet strength must be a finite number." };
    if (indication === "echinococcosis") {
      const w = parseStrictFinite(weightKg);
      if (w === null) return { ok: false as const, error: "Weight (kg) must be a finite number for echinococcosis." };
      return computeMbzIndicationDose({ indication, weightKg: w, tabletStrengthMg: tabMg });
    }
    return computeMbzIndicationDose({ indication, tabletStrengthMg: tabMg });
  }, [indication, weightKg, tabletStrength]);

  const foodRes = useMemo(() => computeMbzFoodDdiGate({ mealType, concomitantMetronidazole: metro, cypModulator: cypMod }), [mealType, metro, cypMod]);

  const labRes = useMemo(() => {
    const a = parseStrictFinite(altUln); const n = parseStrictFinite(anc); const w = parseStrictFinite(weeks);
    if (a === null || n === null || w === null) return { ok: false as const, error: "ALT, ANC, and therapy weeks must be finite numbers." };
    return computeMbzHemeHepGate({ altUlnMultiple: a, ancCellsPerUl: n, therapyWeeks: w });
  }, [altUln, anc, weeks]);

  const active = tab === "mbz-indication-dose" ? doseRes : tab === "mbz-food-ddi-gate" ? foodRes : labRes;

  return (
    <Dialog open={open} onClose={onClose} title="Mebendazole Anthelmintic PK &amp; Safety Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["mbz-indication-dose", "Indication Dose"], ["mbz-food-ddi-gate", "Meal / SJS DDI"], ["mbz-heme-hep-gate", "LFT / ANC Gate"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`mbz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "mbz-indication-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" value={indication} onChange={(e) => setIndication(e.target.value as MebendazoleIndication)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="enterobiasis">Enterobiasis (100mg x1)</option><option value="trichuriasis">Trichuriasis (100mg BID x3d)</option><option value="ascariasis">Ascariasis (100mg BID x3d)</option><option value="hookworm">Hookworm (100mg BID x3d)</option><option value="echinococcosis">Echinococcosis (45mg/kg/d TID)</option></select></label>
            {indication === "echinococcosis" && (
              <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            )}
            <label className="flex flex-col gap-1 text-secondary"><span>Tablet strength (mg)</span><input aria-label="Tablet strength (mg)" value={tabletStrength} onChange={(e) => setTabletStrength(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "mbz-food-ddi-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Meal state</span><select aria-label="Meal state" value={mealType} onChange={(e) => setMealType(e.target.value as "fasted" | "high-fat")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="fasted">Fasted</option><option value="high-fat">High-fat meal</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Concomitant metronidazole</span><select aria-label="Concomitant metronidazole" value={metro} onChange={(e) => setMetro(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Hepatic enzyme modulator</span><select aria-label="Hepatic enzyme modulator" value={cypMod} onChange={(e) => setCypMod(e.target.value as "none" | "cimetidine" | "enzyme-inducer")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="cimetidine">Cimetidine</option><option value="enzyme-inducer">Carbamazepine/Phenytoin</option></select></label>
          </div>
        )}
        {tab === "mbz-heme-hep-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>ALT multiple (x ULN)</span><input aria-label="ALT multiple (x ULN)" value={altUln} onChange={(e) => setAltUln(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ANC (cells/uL)</span><input aria-label="ANC (cells/uL)" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Planned therapy duration (weeks)</span><input aria-label="Planned therapy duration (weeks)" value={weeks} onChange={(e) => setWeeks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mbz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mbz-output">
              {tab === "mbz-indication-dose" && doseRes.ok && `${doseRes.dosePerAdminMg.toFixed(0)}mg x ${String(doseRes.dosesPerDay)}/d x ${String(doseRes.durationDays)}d · Total=${doseRes.cumulativeCourseMg.toFixed(0)}mg`}
              {tab === "mbz-food-ddi-gate" && foodRes.ok && `Bioavail=${foodRes.relativeBioavailabilityFactor.toFixed(1)}x · ${foodRes.sjsTenVerdict}`}
              {tab === "mbz-heme-hep-gate" && labRes.ok && `${labRes.action}`}
            </div>
            {onCreateTable && <Button data-testid="mbz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
