import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTnzAlcoholGate, computeTnzIndicationDose, computeTnzOrganGate, parseStrictFinite, type TinidazoleIndication } from "../lib/tinidazole-pk-dosing-calc";

type Tab = "tnz-indication-dose" | "tnz-alcohol-gate" | "tnz-organ-gate";

export function TinidazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tnz-indication-dose");
  const [indication, setIndication] = useState<TinidazoleIndication>("giardiasis");
  const [patientGroup, setPatientGroup] = useState<"adult" | "pediatric">("adult");
  const [weightKg, setWeightKg] = useState("25");
  const [tabletStrength, setTabletStrength] = useState("500");

  const [hoursSince, setHoursSince] = useState("24");
  const [ethanolPlanned, setEthanolPlanned] = useState<"no" | "yes">("yes");
  const [warfarinLithium, setWarfarinLithium] = useState<"no" | "yes">("no");
  const [cypInducer, setCypInducer] = useState<"no" | "yes">("no");

  const [onHd, setOnHd] = useState<"no" | "yes">("no");
  const [childPugh, setChildPugh] = useState<"A" | "B" | "C">("A");
  const [schedDose, setSchedDose] = useState("2000");

  const doseRes = useMemo(() => {
    const tabMg = parseStrictFinite(tabletStrength);
    if (tabMg === null) return { ok: false as const, error: "Tablet strength must be a finite number." };
    if (patientGroup === "pediatric") {
      const w = parseStrictFinite(weightKg);
      if (w === null) return { ok: false as const, error: "Pediatric weight must be a finite number." };
      return computeTnzIndicationDose({ indication, patientGroup, weightKg: w, tabletStrengthMg: tabMg });
    }
    return computeTnzIndicationDose({ indication, patientGroup, tabletStrengthMg: tabMg });
  }, [indication, patientGroup, weightKg, tabletStrength]);

  const alcRes = useMemo(() => {
    const h = parseStrictFinite(hoursSince);
    if (h === null) return { ok: false as const, error: "Hours since last dose must be a finite number." };
    return computeTnzAlcoholGate({ hoursSinceLastDose: h, ethanolPlanned, warfarinOrLithium: warfarinLithium, strongCyp3a4Inducer: cypInducer });
  }, [hoursSince, ethanolPlanned, warfarinLithium, cypInducer]);

  const orgRes = useMemo(() => {
    const d = parseStrictFinite(schedDose);
    if (d === null) return { ok: false as const, error: "Scheduled daily dose must be a finite number." };
    return computeTnzOrganGate({ onHemodialysis: onHd, childPugh, scheduledDailyDoseMg: d });
  }, [onHd, childPugh, schedDose]);

  const active = tab === "tnz-indication-dose" ? doseRes : tab === "tnz-alcohol-gate" ? alcRes : orgRes;

  return (
    <Dialog open={open} onClose={onClose} title="Tinidazole Nitroimidazole PK &amp; Safety Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["tnz-indication-dose", "Indication Dose"], ["tnz-alcohol-gate", "Ethanol / DDI"], ["tnz-organ-gate", "HD / Hepatic"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`tnz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "tnz-indication-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" value={indication} onChange={(e) => setIndication(e.target.value as TinidazoleIndication)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="giardiasis">Giardiasis (1d)</option><option value="trichomoniasis">Trichomoniasis (1d)</option><option value="intestinal-amebiasis">Intestinal amebiasis (3d)</option><option value="amebic-liver-abscess">Amebic liver abscess (5d)</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Patient group</span><select aria-label="Patient group" value={patientGroup} onChange={(e) => setPatientGroup(e.target.value as "adult" | "pediatric")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="adult">Adult</option><option value="pediatric">Pediatric (&gt;=3y)</option></select></label>
            {patientGroup === "pediatric" && (
              <label className="flex flex-col gap-1 text-secondary"><span>Pediatric weight (kg)</span><input aria-label="Pediatric weight (kg)" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            )}
            <label className="flex flex-col gap-1 text-secondary"><span>Tablet strength (mg)</span><input aria-label="Tablet strength (mg)" value={tabletStrength} onChange={(e) => setTabletStrength(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "tnz-alcohol-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Hours since last dose</span><input aria-label="Hours since last dose" value={hoursSince} onChange={(e) => setHoursSince(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ethanol intake planned</span><select aria-label="Ethanol intake planned" value={ethanolPlanned} onChange={(e) => setEthanolPlanned(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Concomitant warfarin or lithium</span><select aria-label="Concomitant warfarin or lithium" value={warfarinLithium} onChange={(e) => setWarfarinLithium(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Strong CYP3A4 inducer</span><select aria-label="Strong CYP3A4 inducer" value={cypInducer} onChange={(e) => setCypInducer(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {tab === "tnz-organ-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>On hemodialysis</span><select aria-label="On hemodialysis" value={onHd} onChange={(e) => setOnHd(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Child-Pugh class</span><select aria-label="Child-Pugh class" value={childPugh} onChange={(e) => setChildPugh(e.target.value as "A" | "B" | "C")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="A">A</option><option value="B">B</option><option value="C">C</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Scheduled daily dose (mg)</span><input aria-label="Scheduled daily dose (mg)" value={schedDose} onChange={(e) => setSchedDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="tnz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tnz-output">
              {tab === "tnz-indication-dose" && doseRes.ok && `${doseRes.dailyDoseMg.toFixed(0)}mg/d x ${String(doseRes.durationDays)}d · Tabs=${doseRes.nearestHalfTabletsPerDay.toFixed(1)} · Total=${doseRes.cumulativeCourseMg.toFixed(0)}mg`}
              {tab === "tnz-alcohol-gate" && alcRes.ok && `${alcRes.disulfiramAction} · ${alcRes.interactionNote}`}
              {tab === "tnz-organ-gate" && orgRes.ok && `PostHD=${orgRes.supplementalPostHdMg.toFixed(0)}mg · ${orgRes.hepaticVerdict}`}
            </div>
            {onCreateTable && <Button data-testid="tnz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
