// Extended-Interval Aminoglycoside Hartford PK Dialog (Roadmap D4-231).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAminoglycosideKeVd,
  computeHartfordDoseInterval,
  computePeakTroughPredict,
  parseStrictFinite,
} from "../lib/aminoglycoside-hartford-pk-calc";

type Tab = "hartford-dose-interval" | "aminoglycoside-ke-vd" | "peak-trough-predict";

export function AminoglycosideHartfordPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("hartford-dose-interval");
  const [crcl, setCrcl] = useState("80");
  const [c1, setC1] = useState("20");
  const [dose, setDose] = useState("490");

  const hfRes = useMemo(() => {
    const c = parseStrictFinite(crcl);
    return c === null
      ? { ok: false as const, error: "CrCl must be finite." }
      : computeHartfordDoseInterval({ weightKg: 70, crclMlMin: c });
  }, [crcl]);

  const kvRes = useMemo(() => {
    const a = parseStrictFinite(c1);
    return a === null
      ? { ok: false as const, error: "C₁ must be finite." }
      : computeAminoglycosideKeVd({ c1MgL: a, c2MgL: 5, deltaTHr: 6, doseMg: 490 });
  }, [c1]);

  const ptRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    return d === null
      ? { ok: false as const, error: "Dose must be finite." }
      : computePeakTroughPredict({ doseMg: d, vdL: 23, kePerHr: 0.23 });
  }, [dose]);

  const active = tab === "hartford-dose-interval" ? hfRes : tab === "aminoglycoside-ke-vd" ? kvRes : ptRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Aminoglycoside Hartford Extended-Interval PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="agpk-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Aminoglycoside PK calculators">
          {(
            [
              ["hartford-dose-interval", "Hartford Dose"],
              ["aminoglycoside-ke-vd", "Two-Point Fit"],
              ["peak-trough-predict", "Peak / Trough"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`agpk-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "hartford-dose-interval" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>CrCl (mL/min, 70 kg patient)</span>
            <input data-testid="agpk-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "aminoglycoside-ke-vd" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>C₁ (mg/L at end of infusion, C₂ = 5 mg/L, Δt = 6 hr)</span>
            <input value={c1} onChange={(e) => setC1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "peak-trough-predict" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Dose (mg q24h)</span>
            <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="agpk-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="agpk-output">
            {tab === "hartford-dose-interval" && hfRes.ok && <span>{hfRes.doseMg.toFixed(0)} mg q{hfRes.intervalHr}h</span>}
            {tab === "aminoglycoside-ke-vd" && kvRes.ok && <span>t1/2={kvRes.halfLifeHr.toFixed(2)} hr</span>}
            {tab === "peak-trough-predict" && ptRes.ok && <span>Peak={ptRes.cPeakMgL.toFixed(1)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
