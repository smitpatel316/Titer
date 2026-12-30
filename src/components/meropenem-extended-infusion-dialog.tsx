// Meropenem Extended-Infusion PK/PD Dialog (Roadmap D4-267).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMeroFtMic,
  computeMeroInfusionRate,
  computeMeroRenalCrcl,
  parseStrictFinite,
} from "../lib/meropenem-extended-infusion-calc";

type Tab = "mero-ft-mic" | "mero-renal-crcl" | "mero-infusion-rate";

export function MeropenemExtendedInfusionDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("mero-ft-mic");
  const [dose, setDose] = useState("1000");
  const [crcl, setCrcl] = useState("35");

  const ftRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    return d === null
      ? { ok: false as const, error: "Dose must be finite." }
      : computeMeroFtMic({ doseMg: d });
  }, [dose]);

  const renRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    const c = parseStrictFinite(crcl);
    return d === null || c === null
      ? { ok: false as const, error: "Dose and CrCl must be finite." }
      : computeMeroRenalCrcl({ standardDoseMg: d, crclMlMin: c });
  }, [dose, crcl]);

  const rateRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    return d === null
      ? { ok: false as const, error: "Dose must be finite." }
      : computeMeroInfusionRate({ doseMg: d });
  }, [dose]);

  const active = tab === "mero-ft-mic" ? ftRes : tab === "mero-renal-crcl" ? renRes : rateRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Meropenem Extended-Infusion PK/PD"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="mer-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Meropenem modes">
          {(
            [
              ["mero-ft-mic", "fT > MIC"],
              ["mero-renal-crcl", "Renal CrCl"],
              ["mero-infusion-rate", "Pump Rate"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mer-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "mero-ft-mic" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Dose (mg)</span>
            <input data-testid="mer-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "mero-renal-crcl" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>CrCl (mL/min)</span>
            <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "mero-infusion-rate" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Dose (mg in 100 mL over 3 h)</span>
            <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mer-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mer-output">
            {tab === "mero-ft-mic" && ftRes.ok && <span>fT={ftRes.fTAboveMicPct.toFixed(1)}%</span>}
            {tab === "mero-renal-crcl" && renRes.ok && <span>{renRes.recommendedRegimen}</span>}
            {tab === "mero-infusion-rate" && rateRes.ok && <span>Rate={rateRes.rateMlHr.toFixed(1)} mL/h</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
