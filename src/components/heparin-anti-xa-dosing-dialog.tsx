// Heparin Anti-Xa Titration & Enoxaparin Renal Dosing Dialog (Roadmap D4-251).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLmwhEnoxaparinRenal,
  computeUfhAntiXaTitration,
  computeUfhBolusInfusion,
  parseStrictFinite,
} from "../lib/heparin-anti-xa-dosing-calc";

type Tab = "ufh-bolus-infusion" | "ufh-anti-xa-titration" | "lmwh-enoxaparin-renal";

export function HeparinAntiXaDosingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("ufh-bolus-infusion");
  const [wt, setWt] = useState("70");
  const [xa, setXa] = useState("0.25");
  const [rate, setRate] = useState("1250");
  const [crcl, setCrcl] = useState("25");

  const startRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    return w === null
      ? { ok: false as const, error: "Weight must be finite." }
      : computeUfhBolusInfusion({ weightKg: w });
  }, [wt]);

  const titRes = useMemo(() => {
    const a = parseStrictFinite(xa);
    const r = parseStrictFinite(rate);
    const w = parseStrictFinite(wt);
    return a === null || r === null || w === null
      ? { ok: false as const, error: "Anti-Xa, rate, and weight must be finite." }
      : computeUfhAntiXaTitration({ antiXaIUml: a, currentRateUnitsHr: r, weightKg: w });
  }, [xa, rate, wt]);

  const lmwhRes = useMemo(() => {
    const w = parseStrictFinite(wt);
    const c = parseStrictFinite(crcl);
    return w === null || c === null
      ? { ok: false as const, error: "Weight and CrCl must be finite." }
      : computeLmwhEnoxaparinRenal({ weightKg: w, crclMlMin: c });
  }, [wt, crcl]);

  const active = tab === "ufh-bolus-infusion" ? startRes : tab === "ufh-anti-xa-titration" ? titRes : lmwhRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Heparin Anti-Xa & Renal Enoxaparin"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="hep-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Heparin dosing modes">
          {(
            [
              ["ufh-bolus-infusion", "UFH Start"],
              ["ufh-anti-xa-titration", "Anti-Xa Titrate"],
              ["lmwh-enoxaparin-renal", "Enoxaparin"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hep-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "ufh-bolus-infusion" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Weight (kg, 80 U/kg + 18 U/kg/hr)</span>
            <input data-testid="hep-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "ufh-anti-xa-titration" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Anti-Xa (IU/mL)</span>
              <input value={xa} onChange={(e) => setXa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Current Rate (U/hr)</span>
              <input value={rate} onChange={(e) => setRate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "lmwh-enoxaparin-renal" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>CrCl (mL/min, uses Weight)</span>
            <input value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="hep-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hep-output">
            {tab === "ufh-bolus-infusion" && startRes.ok && <span>Bolus={startRes.bolusUnits} · {startRes.infusionUnitsHr} U/h</span>}
            {tab === "ufh-anti-xa-titration" && titRes.ok && <span>New={titRes.newInfusionUnitsHr} U/h</span>}
            {tab === "lmwh-enoxaparin-renal" && lmwhRes.ok && <span>{lmwhRes.doseMg} mg {lmwhRes.interval}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
