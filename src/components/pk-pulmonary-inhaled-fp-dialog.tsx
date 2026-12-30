// Pulmonary Inhaled Fine-Particle Dose & Absorption Split Dialog (Roadmap D4-223).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFineParticleDose,
  computeLungDepositedDose,
  computePulmonaryAbsorptionSplit,
  parseStrictFinite,
} from "../lib/pk-pulmonary-inhaled-fp-calc";

type Tab = "fine-particle-dose" | "lung-deposited-dose" | "pulmonary-absorption-split";

export function PkPulmonaryInhaledFpDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("fine-particle-dose");
  const [emitted, setEmitted] = useState("100");
  const [fpf, setFpf] = useState("40");
  const [depPct, setDepPct] = useState("30");
  const [fOral, setFOral] = useState("0.1");

  const fpRes = useMemo(() => {
    const e = parseStrictFinite(emitted);
    const f = parseStrictFinite(fpf);
    return e === null || f === null
      ? { ok: false as const, error: "Dose and FPF must be finite." }
      : computeFineParticleDose({ emittedDoseUg: e, fpfPct: f });
  }, [emitted, fpf]);

  const lddRes = useMemo(() => {
    const e = parseStrictFinite(emitted);
    const d = parseStrictFinite(depPct);
    return e === null || d === null
      ? { ok: false as const, error: "Dose and deposition % must be finite." }
      : computeLungDepositedDose({ emittedDoseUg: e, lungDepositionPct: d });
  }, [emitted, depPct]);

  const splitRes = useMemo(() => {
    const fo = parseStrictFinite(fOral);
    return fo === null
      ? { ok: false as const, error: "Oral bioavailability must be finite." }
      : computePulmonaryAbsorptionSplit({ lungDepositedUg: 30, swallowedUg: 70, fLung: 1, fOral: fo });
  }, [fOral]);

  const active = tab === "fine-particle-dose" ? fpRes : tab === "lung-deposited-dose" ? lddRes : splitRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Pulmonary Inhaled FPD & Absorption Split"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="pulm-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Pulmonary PK calculators">
          {(
            [
              ["fine-particle-dose", "FPD"],
              ["lung-deposited-dose", "LDD"],
              ["pulmonary-absorption-split", "Absorption Split"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`pulm-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "fine-particle-dose" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Emitted Dose (µg)</span>
              <input value={emitted} onChange={(e) => setEmitted(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>FPF (%)</span>
              <input data-testid="pulm-fpf" value={fpf} onChange={(e) => setFpf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "lung-deposited-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Lung Deposition (%)</span>
            <input value={depPct} onChange={(e) => setDepPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "pulmonary-absorption-split" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Swallowed Oral F_oral</span>
            <input value={fOral} onChange={(e) => setFOral(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pulm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pulm-output">
            {tab === "fine-particle-dose" && fpRes.ok && <span>FPD={fpRes.fineParticleDoseUg.toFixed(1)} µg</span>}
            {tab === "lung-deposited-dose" && lddRes.ok && <span>LDD={lddRes.lungDepositedUg.toFixed(1)} µg</span>}
            {tab === "pulmonary-absorption-split" && splitRes.ok && <span>Lung={splitRes.pulmonarySharePct.toFixed(1)}%</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
