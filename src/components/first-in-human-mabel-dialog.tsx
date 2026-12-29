// First-in-Human MABEL & MRSD Safety Dialog (Roadmap D4-133).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEscalationCohorts,
  computeMabelRoDose,
  computeMrsdSafetyMargin,
  parseStrictFinite,
} from "../lib/first-in-human-mabel-calc";

export function FirstInHumanMabelDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"mabel-ro-dose" | "mrsd-safety-margin" | "escalation-cohorts">("mabel-ro-dose");
  const [ro, setRo] = useState("10");
  const [noael, setNoael] = useState("10");
  const [startDose, setStartDose] = useState("0.1");

  const mabRes = useMemo(() => {
    const r = parseStrictFinite(ro);
    return r === null ? { ok: false as const, error: "Target RO% must be finite." } : computeMabelRoDose({ targetRoPct: r, kdNm: 1, mwKda: 150, vdMlKg: 50, bodyWeightKg: 70 });
  }, [ro]);

  const mrsdRes = useMemo(() => {
    const n = parseStrictFinite(noael);
    // Compare against the MABEL tab's own dose (70 kg), not a fixed
    // 0.05 mg/kg placeholder; animal Km=12 (monkey), safety factor 10.
    const mabelMgKg = mabRes.ok ? mabRes.mabelDoseMg / 70 : 0.05;
    return n === null ? { ok: false as const, error: "NOAEL must be finite." } : computeMrsdSafetyMargin({ noaelMgKg: n, animalKm: 12, safetyFactor: 10, mabelMgKg });
  }, [noael, mabRes]);

  const escRes = useMemo(() => {
    const s = parseStrictFinite(startDose);
    return s === null ? { ok: false as const, error: "Start dose must be finite." } : computeEscalationCohorts({ startDoseMg: s, cohorts: 5, scheme: "modified-fibonacci" });
  }, [startDose]);

  const active = tab === "mabel-ro-dose" ? mabRes : tab === "mrsd-safety-margin" ? mrsdRes : escRes;

  return (
    <Dialog open={open} onClose={onClose} title="FIH MABEL Receptor Occupancy & MRSD Planner" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="fih-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="FIH MABEL calculators">
          {([["mabel-ro-dose", "MABEL RO%"], ["mrsd-safety-margin", "MRSD Safety"], ["escalation-cohorts", "Escalation"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`fih-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "mabel-ro-dose" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Target RO (%)</span><input data-testid="fih-ro" value={ro} onChange={(e) => setRo(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "mrsd-safety-margin" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Animal NOAEL (mg/kg) [Km=12, SF=10, vs MABEL tab]</span><input value={noael} onChange={(e) => setNoael(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {tab === "escalation-cohorts" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Starting dose (mg)</span><input value={startDose} onChange={(e) => setStartDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="fih-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fih-output">
            {tab === "mabel-ro-dose" && mabRes.ok && <span>MABEL={mabRes.mabelDoseMg.toPrecision(4)} mg ({mabRes.mabelDoseUgKg.toPrecision(4)} µg/kg)</span>}
            {tab === "mrsd-safety-margin" && mrsdRes.ok && <span>Driver={mrsdRes.driver} | Margin={mrsdRes.safetyMarginFold.toFixed(0)}×</span>}
            {tab === "escalation-cohorts" && escRes.ok && <span>{escRes.dosesMg.length} cohorts (top={escRes.dosesMg[escRes.dosesMg.length - 1].toFixed(2)} mg)</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
