import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNicCestodeDose, computeNicCounselGate, computeNicCysticercosisGate, parseStrictFinite, type NiclosamideSpecies } from "../lib/niclosamide-pk-dosing-calc";

type Tab = "nic-cestode-dose" | "nic-cyst-gate" | "nic-counsel-gate";

export function NiclosamidePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("nic-cestode-dose");
  const [species, setSpecies] = useState<NiclosamideSpecies>("taenia-saginata");
  const [patientGroup, setPatientGroup] = useState<"adult" | "pediatric">("adult");
  const [weightKg, setWeightKg] = useState("65");

  const [tSolium, setTSolium] = useState<"no" | "yes">("no");
  const [ncc, setNcc] = useState<"no" | "yes">("no");
  const [purg, setPurg] = useState<"yes" | "no">("yes");

  const [ageY, setAgeY] = useState("30");
  const [canChew, setCanChew] = useState<"yes" | "no">("yes");
  const [ethanol, setEthanol] = useState<"no" | "yes">("no");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg);
    if (w === null) return { ok: false as const, error: "Weight must be a finite number." };
    return computeNicCestodeDose({ species, weightKg: w, patientGroup });
  }, [species, weightKg, patientGroup]);

  const cysRes = useMemo(() => computeNicCysticercosisGate({
    suspectedTaeniaSolium: tSolium, neurocysticercosisSymptoms: ncc, purgativePlannedAt2h: purg,
  }), [tSolium, ncc, purg]);

  const cnsRes = useMemo(() => {
    const a = parseStrictFinite(ageY);
    if (a === null) return { ok: false as const, error: "Age must be a finite number." };
    return computeNicCounselGate({ patientAgeYears: a, ableToChewTablets: canChew, ethanolDuringTreatment: ethanol });
  }, [ageY, canChew, ethanol]);

  const active = tab === "nic-cestode-dose" ? doseRes : tab === "nic-cyst-gate" ? cysRes : cnsRes;

  return (
    <Dialog open={open} onClose={onClose} title="Niclosamide Cestode PK &amp; Safety Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["nic-cestode-dose", "Cestode Dose"], ["nic-cyst-gate", "T. solium Gate"], ["nic-counsel-gate", "Chew / Counsel"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`nic-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "nic-cestode-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Cestode species</span><select aria-label="Cestode species" value={species} onChange={(e) => setSpecies(e.target.value as NiclosamideSpecies)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="taenia-saginata">Taenia saginata (1d)</option><option value="diphyllobothrium-latum">Diphyllobothrium latum (1d)</option><option value="hymenolepis-nana">Hymenolepis nana (7d)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Patient group</span><select aria-label="Patient group" value={patientGroup} onChange={(e) => setPatientGroup(e.target.value as "adult" | "pediatric")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult</option><option value="pediatric">Pediatric</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "nic-cyst-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Suspected T. solium</span><select aria-label="Suspected T. solium" value={tSolium} onChange={(e) => setTSolium(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Neurocysticercosis symptoms</span><select aria-label="Neurocysticercosis symptoms" value={ncc} onChange={(e) => setNcc(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>2h post-dose purgative planned</span><select aria-label="2h post-dose purgative planned" value={purg} onChange={(e) => setPurg(e.target.value as "yes" | "no")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes</option><option value="no">No</option></select></label>
          </div>
        )}
        {tab === "nic-counsel-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Patient age (years)</span><input aria-label="Patient age (years)" value={ageY} onChange={(e) => setAgeY(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Able to chew tablets thoroughly</span><select aria-label="Able to chew tablets thoroughly" value={canChew} onChange={(e) => setCanChew(e.target.value as "yes" | "no")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes</option><option value="no">No (crush in water)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ethanol during treatment</span><select aria-label="Ethanol during treatment" value={ethanol} onChange={(e) => setEthanol(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="nic-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nic-output">
              {tab === "nic-cestode-dose" && doseRes.ok && `Day1=${String(doseRes.day1DoseMg)}mg · Days=${String(doseRes.totalDays)} · Total=${String(doseRes.cumulativeMg)}mg (${String(doseRes.totalTablets500Mg)} tabs)`}
              {tab === "nic-cyst-gate" && cysRes.ok && `${cysRes.action}`}
              {tab === "nic-counsel-gate" && cnsRes.ok && `${cnsRes.administrationMethod} · ${cnsRes.counselingNote}`}
            </div>
            {onCreateTable && <Button data-testid="nic-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
