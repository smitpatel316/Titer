// Ganciclovir / Valganciclovir PK & Renal Dialog (Roadmap D4-269).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGancIvWeight,
  computeValganPediatricBsa,
  computeValganRenalCrcl,
  parseStrictFinite,
} from "../lib/ganciclovir-valganciclovir-pk-calc";

type Tab = "ganc-iv-weight" | "valgan-renal-crcl" | "valgan-pediatric-bsa";

export function GanciclovirValganciclovirPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("ganc-iv-weight");
  const [weight, setWeight] = useState("70");
  const [crcl, setCrcl] = useState("45");
  const [bsa, setBsa] = useState("1.2");
  const [pedCrcl, setPedCrcl] = useState("80");

  const ivRes = useMemo(() => {
    const w = parseStrictFinite(weight);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeGancIvWeight({ weightKg: w });
  }, [weight]);

  const renRes = useMemo(() => {
    const c = parseStrictFinite(crcl);
    return c === null
      ? { ok: false as const, error: "CrCl must be finite." }
      : computeValganRenalCrcl({ crclMlMin: c });
  }, [crcl]);

  const pedRes = useMemo(() => {
    const b = parseStrictFinite(bsa);
    const c = parseStrictFinite(pedCrcl);
    return b === null || c === null
      ? { ok: false as const, error: "BSA and CrCl must be finite." }
      : computeValganPediatricBsa({ bsaM2: b, crclMlMin: c });
  }, [bsa, pedCrcl]);

  const active = tab === "ganc-iv-weight" ? ivRes : tab === "valgan-renal-crcl" ? renRes : pedRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ganciclovir / Valganciclovir PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="gan-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Ganciclovir modes">
          {(
            [
              ["ganc-iv-weight", "IV Weight"],
              ["valgan-renal-crcl", "Renal CrCl"],
              ["valgan-pediatric-bsa", "Pediatric BSA"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`gan-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "ganc-iv-weight" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Body Weight (kg, 5 mg/kg)</span>
            <input data-testid="gan-wt" value={weight} onChange={(e) => setWeight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "valgan-renal-crcl" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>CrCl (mL/min)</span>
            <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "valgan-pediatric-bsa" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>BSA (m²)</span>
              <input value={bsa} onChange={(e) => setBsa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>CrCl (mL/min)</span>
              <input value={pedCrcl} onChange={(e) => setPedCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="gan-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gan-output">
            {tab === "ganc-iv-weight" && ivRes.ok && <span>Ind={ivRes.inductionMg.toFixed(0)} mg</span>}
            {tab === "valgan-renal-crcl" && renRes.ok && <span>{renRes.inductionRegimen}</span>}
            {tab === "valgan-pediatric-bsa" && pedRes.ok && <span>Dose={pedRes.dailyDoseMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
