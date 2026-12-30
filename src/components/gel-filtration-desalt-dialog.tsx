// Gel Filtration / PD-10 / Zeba Spin Desalting Dialog (Roadmap D4-222).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBufferSaltRemoval,
  computeDesaltSampleLoad,
  computeDilutionRecoveryFactor,
  parseStrictFinite,
} from "../lib/gel-filtration-desalt-calc";

type Tab = "desalt-sample-load" | "dilution-recovery-factor" | "buffer-salt-removal";

export function GelFiltrationDesaltDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("desalt-sample-load");
  const [sampleVol, setSampleVol] = useState("2");
  const [eluteVol, setEluteVol] = useState("3.5");
  const [saltMm, setSaltMm] = useState("500");

  const loadRes = useMemo(() => {
    const s = parseStrictFinite(sampleVol);
    return s === null
      ? { ok: false as const, error: "Sample volume must be finite." }
      : computeDesaltSampleLoad({ sampleVolMl: s });
  }, [sampleVol]);

  const dilRes = useMemo(() => {
    const s = parseStrictFinite(sampleVol);
    const e = parseStrictFinite(eluteVol);
    return s === null || e === null
      ? { ok: false as const, error: "Volumes must be finite." }
      : computeDilutionRecoveryFactor({ sampleVolMl: s, elutionVolMl: e, initialConcMgMl: 4, recoveryPct: 90 });
  }, [sampleVol, eluteVol]);

  const saltRes = useMemo(() => {
    const c = parseStrictFinite(saltMm);
    return c === null
      ? { ok: false as const, error: "Initial salt concentration must be finite." }
      : computeBufferSaltRemoval({ initialSaltMm: c, saltRemovalPct: 90, passes: 2 });
  }, [saltMm]);

  const active = tab === "desalt-sample-load" ? loadRes : tab === "dilution-recovery-factor" ? dilRes : saltRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Gel Filtration & Spin Desalting"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="desalt-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Desalting calculators">
          {(
            [
              ["desalt-sample-load", "Sample Load"],
              ["dilution-recovery-factor", "Dilution"],
              ["buffer-salt-removal", "Salt Removal"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`desalt-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "desalt-sample-load" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Sample Volume (mL, PD-10 8.3 mL bed)</span>
            <input data-testid="desalt-vol" value={sampleVol} onChange={(e) => setSampleVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "dilution-recovery-factor" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Elution Volume (mL)</span>
            <input value={eluteVol} onChange={(e) => setEluteVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "buffer-salt-removal" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Initial Salt (mM, 2 passes @ 90%)</span>
            <input value={saltMm} onChange={(e) => setSaltMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="desalt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="desalt-output">
            {tab === "desalt-sample-load" && loadRes.ok && <span>Load={loadRes.pctCapacityUsed.toFixed(1)}% ({loadRes.withinSpec ? "OK" : "OVERLOAD"})</span>}
            {tab === "dilution-recovery-factor" && dilRes.ok && <span>DF={dilRes.dilutionFactor.toFixed(2)}×</span>}
            {tab === "buffer-salt-removal" && saltRes.ok && <span>Salt={saltRes.finalSaltMm.toFixed(1)} mM</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
