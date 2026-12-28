// Bioprocess Oxygen Mass Transfer (kLa / OTR), Impeller Power & P/V Scale-Up Dialog (Roadmap D4-91).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeImpellerPower,
  computeOtrKla,
  computeScaleUpPv,
  parseStrictFinite,
} from "../lib/bioprocess-kla-otr-calc";

export function BioprocessKlaOtrDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"otr" | "power" | "scale-up">("otr");

  const [kla, setKla] = useState("120");
  const [cStar, setCStar] = useState("7.0");
  const [cLiq, setCLiq] = useState("2.0");

  const [np, setNp] = useState("5.0");
  const [rho, setRho] = useState("1000");
  const [rpm, setRpm] = useState("300");
  const [diam, setDiam] = useState("0.1");
  const [volL, setVolL] = useState("10");

  const [criterion, setCriterion] = useState<"constant-pv" | "constant-tip-speed">("constant-pv");
  const [targetDiam, setTargetDiam] = useState("0.5");

  const otrRes = useMemo(() => {
    const vals = [kla, cStar, cLiq].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "kLa, C*, and C_L must be finite numbers." };
    const [klaPerHr, cStarMgL, cLiquidMgL] = vals as number[];
    return computeOtrKla({ klaPerHr, cStarMgL, cLiquidMgL });
  }, [kla, cStar, cLiq]);

  const pwrRes = useMemo(() => {
    const vals = [np, rho, rpm, diam, volL].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All impeller power parameters must be finite." };
    const [powerNumberNp, densityKgM3, vRpm, impellerDiameterM, volumeL] = vals as number[];
    return computeImpellerPower({ powerNumberNp, densityKgM3, rpm: vRpm, impellerDiameterM, volumeL });
  }, [np, rho, rpm, diam, volL]);

  const scaleRes = useMemo(() => {
    const vals = [rpm, diam, targetDiam].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "RPM and diameters must be finite numbers." };
    const [sourceRpm, sourceDiameterM, targetDiameterM] = vals as number[];
    return computeScaleUpPv({ criterion, sourceRpm, sourceDiameterM, targetDiameterM });
  }, [criterion, rpm, diam, targetDiam]);

  const activeResult = tab === "otr" ? otrRes : tab === "power" ? pwrRes : scaleRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Bioprocess kLa, OTR & P/V Scale-Up"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="kla-insert-btn" onClick={() => onCreateTable(activeTable)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Bioprocess kLa calculators">
          {(
            [
              ["otr", "OTR & kLa"],
              ["power", "Impeller Power"],
              ["scale-up", "Scale-Up"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`kla-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "otr" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>kLa (h⁻¹)</span>
              <input data-testid="kla-value" value={kla} onChange={(e) => setKla(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C* (mg O₂/L)</span>
              <input value={cStar} onChange={(e) => setCStar(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C_L (mg O₂/L)</span>
              <input value={cLiq} onChange={(e) => setCLiq(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "power" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Np</span>
              <input value={np} onChange={(e) => setNp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ρ (kg/m³)</span>
              <input value={rho} onChange={(e) => setRho(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>RPM</span>
              <input value={rpm} onChange={(e) => setRpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>D (m)</span>
              <input value={diam} onChange={(e) => setDiam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Volume (L)</span>
              <input value={volL} onChange={(e) => setVolL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "scale-up" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Criterion</span>
              <select
                value={criterion}
                onChange={(e) => setCriterion(e.target.value as "constant-pv" | "constant-tip-speed")}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="constant-pv">Constant P/V</option>
                <option value="constant-tip-speed">Constant tip speed</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Source RPM</span>
              <input value={rpm} onChange={(e) => setRpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Source D (m)</span>
              <input value={diam} onChange={(e) => setDiam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target D (m)</span>
              <input value={targetDiam} onChange={(e) => setTargetDiam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="kla-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {activeResult.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5" data-testid="kla-output">
            {tab === "otr" && otrRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>OTR: {otrRes.otrMgLHr.toFixed(1)} mg/L/h</span>
                <span>{otrRes.otrMmolLHr.toFixed(2)} mmol/L/h</span>
              </div>
            )}
            {tab === "power" && pwrRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>P: {pwrRes.powerW.toFixed(2)} W</span>
                <span>P/V: {pwrRes.pvWM3.toFixed(1)} W/m³</span>
                <span>v_tip: {pwrRes.tipSpeedMS.toFixed(2)} m/s</span>
              </div>
            )}
            {tab === "scale-up" && scaleRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>Target RPM: {scaleRes.targetRpm.toFixed(1)}</span>
                <span>P/V ratio: {scaleRes.pvRatio.toFixed(2)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
