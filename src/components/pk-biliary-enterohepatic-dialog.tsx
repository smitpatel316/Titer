// Biliary Clearance & Enterohepatic Recirculation PK Dialog (Roadmap D4-219).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBiliaryClearance,
  computeEhrFractionAuc,
  computeSecondaryPeakRecirc,
  parseStrictFinite,
} from "../lib/pk-biliary-enterohepatic-calc";

type Tab = "ehr-fraction-auc" | "biliary-clearance" | "secondary-peak-recirc";

export function PkBiliaryEnterohepaticDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("ehr-fraction-auc");
  const [fb, setFb] = useState("0.5");
  const [fr, setFr] = useState("0.5");
  const [amtBile, setAmtBile] = useState("20");
  const [cSec, setCSec] = useState("25");

  const ehrRes = useMemo(() => {
    const b = parseStrictFinite(fb);
    const r = parseStrictFinite(fr);
    return b === null || r === null
      ? { ok: false as const, error: "Fractions must be finite." }
      : computeEhrFractionAuc({ fractionBiliary: b, fractionReabsorbed: r });
  }, [fb, fr]);

  const bileRes = useMemo(() => {
    const a = parseStrictFinite(amtBile);
    return a === null
      ? { ok: false as const, error: "Amount must be finite." }
      : computeBiliaryClearance({ amountBileUg: a, aucPlasmaUgMinMl: 10, clTotalMlMinKg: 5 });
  }, [amtBile]);

  const spRes = useMemo(() => {
    const c = parseStrictFinite(cSec);
    return c === null
      ? { ok: false as const, error: "Secondary peak concentration must be finite." }
      : computeSecondaryPeakRecirc({ cMaxPrimary: 100, cMaxSecondary: c, tSecondaryHr: 8 });
  }, [cSec]);

  const active = tab === "ehr-fraction-auc" ? ehrRes : tab === "biliary-clearance" ? bileRes : spRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Biliary Clearance & Enterohepatic Recirculation"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="ehr-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Biliary EHR PK calculators">
          {(
            [
              ["ehr-fraction-auc", "EHR AUC"],
              ["biliary-clearance", "CL_bile"],
              ["secondary-peak-recirc", "2° Peak"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ehr-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "ehr-fraction-auc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Biliary fraction f_b</span>
              <input data-testid="ehr-fb" value={fb} onChange={(e) => setFb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Reabsorbed fraction f_r</span>
              <input value={fr} onChange={(e) => setFr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "biliary-clearance" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Amount Excreted in Bile (µg/kg)</span>
            <input value={amtBile} onChange={(e) => setAmtBile(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "secondary-peak-recirc" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Secondary Peak C_max2</span>
            <input value={cSec} onChange={(e) => setCSec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ehr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ehr-output">
            {tab === "ehr-fraction-auc" && ehrRes.ok && <span>AUC_factor={ehrRes.aucInflationFactor.toFixed(3)}×</span>}
            {tab === "biliary-clearance" && bileRes.ok && <span>CL_bile={bileRes.clBileMlMinKg.toFixed(2)}</span>}
            {tab === "secondary-peak-recirc" && spRes.ok && <span>Ratio={spRes.peakRatio.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
