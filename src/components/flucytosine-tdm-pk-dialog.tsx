// Flucytosine TDM PK Dialog (Roadmap D4-281).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFlucytosinePeakCheck,
  computeFlucytosineRenalInterval,
  computeFlucytosineWeightDose,
  parseStrictFinite,
} from "../lib/flucytosine-tdm-pk-calc";

type Tab = "flucytosine-peak-check" | "flucytosine-renal-interval" | "flucytosine-weight-dose";

export function FlucytosineTdmPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("flucytosine-peak-check");
  const [peak, setPeak] = useState("55");
  const [crcl, setCrcl] = useState("30");
  const [weight, setWeight] = useState("70");

  const pkRes = useMemo(() => {
    const p = parseStrictFinite(peak);
    return p === null ? { ok: false as const, error: "Peak must be finite." } : computeFlucytosinePeakCheck({ peakMgL: p });
  }, [peak]);

  const renRes = useMemo(() => {
    const c = parseStrictFinite(crcl);
    return c === null ? { ok: false as const, error: "CrCl must be finite." } : computeFlucytosineRenalInterval({ crclMlMin: c });
  }, [crcl]);

  const wtRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null ? { ok: false as const, error: "Weight must be finite." } : computeFlucytosineWeightDose({ weightKg: w });
  }, [weight]);

  const active = tab === "flucytosine-peak-check" ? pkRes : tab === "flucytosine-renal-interval" ? renRes : wtRes;

  return (
    <Dialog open={open} onClose={onClose} title="Flucytosine TDM PK">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["flucytosine-peak-check", "2-hr Peak"],
            ["flucytosine-renal-interval", "Renal"],
            ["flucytosine-weight-dose", "Weight Dose"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`5fc-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "flucytosine-peak-check" && (
          <label className="flex flex-col gap-1 text-secondary"><span>2-hr Peak (mg/L)</span><input data-testid="5fc-peak" value={peak} onChange={(e) => setPeak(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "flucytosine-renal-interval" && (
          <label className="flex flex-col gap-1 text-secondary"><span>CrCl (mL/min)</span><input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "flucytosine-weight-dose" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="5fc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="5fc-output">
              {tab === "flucytosine-peak-check" && pkRes.ok && pkRes.status}
              {tab === "flucytosine-renal-interval" && renRes.ok && renRes.interval}
              {tab === "flucytosine-weight-dose" && wtRes.ok && `Dose=${wtRes.perDoseMg.toFixed(0)} mg`}
            </div>
            {onCreateTable && <Button data-testid="5fc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
