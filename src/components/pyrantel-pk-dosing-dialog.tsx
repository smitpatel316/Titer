import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePyrAntagGate, computePyrBaseDose, computePyrHouseholdGate, parseStrictFinite, type PyrantelIndication } from "../lib/pyrantel-pk-dosing-calc";

type Tab = "pyr-base-dose" | "pyr-antag-gate" | "pyr-household-gate";

export function PyrantelPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pyr-base-dose");
  const [indication, setIndication] = useState<PyrantelIndication>("enterobiasis");
  const [weightKg, setWeightKg] = useState("65");
  const [suspConc, setSuspConc] = useState("50");

  const [piperazine, setPiperazine] = useState<"no" | "yes">("no");
  const [hepatic, setHepatic] = useState<"none" | "mild-mod" | "severe">("none");
  const [anemia, setAnemia] = useState<"no" | "yes">("no");

  const [ageY, setAgeY] = useState("8");
  const [pregnant, setPregnant] = useState<"no" | "yes">("no");
  const [hhMembers, setHhMembers] = useState("4");

  const doseRes = useMemo(() => {
    const w = parseStrictFinite(weightKg); const s = parseStrictFinite(suspConc);
    if (w === null || s === null) return { ok: false as const, error: "Weight and suspension concentration must be finite numbers." };
    return computePyrBaseDose({ indication, weightKg: w, suspensionMgBasePerMl: s });
  }, [indication, weightKg, suspConc]);

  const antRes = useMemo(() => computePyrAntagGate({
    concomitantPiperazine: piperazine, hepaticImpairment: hepatic, severeAnemiaOrMalnutrition: anemia,
  }), [piperazine, hepatic, anemia]);

  const hhRes = useMemo(() => {
    const a = parseStrictFinite(ageY); const h = parseStrictFinite(hhMembers);
    if (a === null || h === null) return { ok: false as const, error: "Age and household count must be finite numbers." };
    return computePyrHouseholdGate({ patientAgeYears: a, pregnant, indication, householdMembersCount: h });
  }, [ageY, pregnant, indication, hhMembers]);

  const active = tab === "pyr-base-dose" ? doseRes : tab === "pyr-antag-gate" ? antRes : hhRes;

  return (
    <Dialog open={open} onClose={onClose} title="Pyrantel Pamoate Anthelmintic PK &amp; Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["pyr-base-dose", "Base Weight Dose"], ["pyr-antag-gate", "Piperazine/Hep"], ["pyr-household-gate", "Household/Age"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`pyr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "pyr-base-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" value={indication} onChange={(e) => setIndication(e.target.value as PyrantelIndication)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="enterobiasis">Enterobiasis (1d + 2w)</option><option value="ascariasis">Ascariasis (1d)</option><option value="hookworm">Hookworm (3d)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Suspension (mg base/mL)</span><input aria-label="Suspension concentration (mg base/mL)" value={suspConc} onChange={(e) => setSuspConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "pyr-antag-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Concomitant piperazine</span><select aria-label="Concomitant piperazine" value={piperazine} onChange={(e) => setPiperazine(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Hepatic impairment</span><select aria-label="Hepatic impairment" value={hepatic} onChange={(e) => setHepatic(e.target.value as "none" | "mild-mod" | "severe")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="mild-mod">Mild-moderate</option><option value="severe">Severe</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Severe anemia or malnutrition</span><select aria-label="Severe anemia or malnutrition" value={anemia} onChange={(e) => setAnemia(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {tab === "pyr-household-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Patient age (years)</span><input aria-label="Patient age (years)" value={ageY} onChange={(e) => setAgeY(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Pregnant</span><select aria-label="Pregnant" value={pregnant} onChange={(e) => setPregnant(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Household members</span><input aria-label="Household members" value={hhMembers} onChange={(e) => setHhMembers(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pyr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pyr-output">
              {tab === "pyr-base-dose" && doseRes.ok && `Base=${doseRes.cappedBaseMg.toFixed(1)}mg · Susp=${doseRes.suspensionMlPerDose.toFixed(2)}mL x ${String(doseRes.durationDays)}d`}
              {tab === "pyr-antag-gate" && antRes.ok && `${antRes.action}`}
              {tab === "pyr-household-gate" && hhRes.ok && `Doses=${String(hhRes.totalHouseholdDoses)} · RepeatDay=${String(hhRes.repeatDay)} · ${hhRes.agePregnancyVerdict}`}
            </div>
            {onCreateTable && <Button data-testid="pyr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
