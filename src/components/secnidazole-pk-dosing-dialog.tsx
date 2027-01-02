import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSecSafetyDdiGate, computeSecSingleDose, computeSecWindowGate, parseStrictFinite } from "../lib/secnidazole-pk-dosing-calc";

type Tab = "sec-single-dose" | "sec-window-gate" | "sec-safety-gate";

export function SecnidazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sec-single-dose");
  const [indication, setIndication] = useState<"bacterial-vaginosis" | "trichomoniasis">("bacterial-vaginosis");
  const [ageY, setAgeY] = useState("28");
  const [partners, setPartners] = useState("1");

  const [hoursSince, setHoursSince] = useState("24");
  const [breastfeeding, setBreastfeeding] = useState<"no" | "yes">("yes");
  const [ethanol, setEthanol] = useState<"no" | "yes">("no");

  const [allergy, setAllergy] = useState<"no" | "yes">("no");
  const [cockayne, setCockayne] = useState<"no" | "yes">("no");
  const [candida, setCandida] = useState<"no" | "yes">("no");
  const [warfarin, setWarfarin] = useState<"no" | "yes">("no");

  const doseRes = useMemo(() => {
    const a = parseStrictFinite(ageY); const p = parseStrictFinite(partners);
    if (a === null || p === null) return { ok: false as const, error: "Age and partner count must be finite numbers." };
    return computeSecSingleDose({ indication, patientAgeYears: a, partnerTreatmentCount: p });
  }, [indication, ageY, partners]);

  const winRes = useMemo(() => {
    const h = parseStrictFinite(hoursSince);
    if (h === null) return { ok: false as const, error: "Hours since dose must be a finite number." };
    return computeSecWindowGate({ hoursSinceDose: h, breastfeeding, ethanolPlanned: ethanol });
  }, [hoursSince, breastfeeding, ethanol]);

  const safRes = useMemo(() => computeSecSafetyDdiGate({
    nitroimidazoleAllergy: allergy, cockayneSyndrome: cockayne, recurrentCandidiasisHistory: candida, concomitantWarfarin: warfarin,
  }), [allergy, cockayne, candida, warfarin]);

  const active = tab === "sec-single-dose" ? doseRes : tab === "sec-window-gate" ? winRes : safRes;

  return (
    <Dialog open={open} onClose={onClose} title="Secnidazole Single-Dose PK &amp; Safety Gates">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["sec-single-dose", "2g Granule Dose"], ["sec-window-gate", "96h Lactation"], ["sec-safety-gate", "Safety / DDI"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`sec-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "sec-single-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Indication" value={indication} onChange={(e) => setIndication(e.target.value as "bacterial-vaginosis" | "trichomoniasis")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="bacterial-vaginosis">Bacterial vaginosis</option><option value="trichomoniasis">Trichomoniasis</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Patient age (years)</span><input aria-label="Patient age (years)" value={ageY} onChange={(e) => setAgeY(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Partners to treat concurrently</span><input aria-label="Partners to treat concurrently" value={partners} onChange={(e) => setPartners(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "sec-window-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Hours since 2 g dose</span><input aria-label="Hours since 2 g dose" value={hoursSince} onChange={(e) => setHoursSince(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Breastfeeding</span><select aria-label="Breastfeeding" value={breastfeeding} onChange={(e) => setBreastfeeding(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ethanol intake planned</span><select aria-label="Ethanol intake planned" value={ethanol} onChange={(e) => setEthanol(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {tab === "sec-safety-gate" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Nitroimidazole allergy</span><select aria-label="Nitroimidazole allergy" value={allergy} onChange={(e) => setAllergy(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cockayne syndrome</span><select aria-label="Cockayne syndrome" value={cockayne} onChange={(e) => setCockayne(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Recurrent candidiasis history</span><select aria-label="Recurrent candidiasis history" value={candida} onChange={(e) => setCandida(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Concomitant warfarin</span><select aria-label="Concomitant warfarin" value={warfarin} onChange={(e) => setWarfarin(e.target.value as "no" | "yes")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="sec-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sec-output">
              {tab === "sec-single-dose" && doseRes.ok && `Dose=${String(doseRes.dosePerPersonMg)}mg · Packets=${String(doseRes.totalPacketsNeeded)} · t1/2=${String(doseRes.halfLifeHours)}h`}
              {tab === "sec-window-gate" && winRes.ok && `${winRes.lactationVerdict}`}
              {tab === "sec-safety-gate" && safRes.ok && `${safRes.action} · ${safRes.monitoringNote}`}
            </div>
            {onCreateTable && <Button data-testid="sec-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
