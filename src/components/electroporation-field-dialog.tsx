// Electroporation Field Strength, RC Decay, Heating & Cuvette Scaling Dialog (Roadmap D4-90).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCuvetteScaling,
  computeElectroporationField,
  computeElectroporationHeating,
  parseStrictFinite,
} from "../lib/electroporation-field-calc";

export function ElectroporationFieldDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"field-tau" | "energy" | "cuvette-scale">("field-tau");

  const [voltage, setVoltage] = useState("1800");
  const [gap, setGap] = useState("1");
  const [cap, setCap] = useState("25");
  const [res, setRes] = useState("200");

  const [energyJ, setEnergyJ] = useState("4.0");
  const [volUl, setVolUl] = useState("100");

  const [targetGap, setTargetGap] = useState("2");
  const [srcVolUl, setSrcVolUl] = useState("40");

  const fieldRes = useMemo(() => {
    const vals = [voltage, gap, cap, res].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Voltage, gap, capacitance, and resistance must be finite." };
    const [voltageV, gapMm, capacitanceUf, resistanceOhm] = vals as number[];
    return computeElectroporationField({ voltageV, gapMm, capacitanceUf, resistanceOhm });
  }, [voltage, gap, cap, res]);

  const heatRes = useMemo(() => {
    const vals = [energyJ, volUl].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Energy and volume must be finite numbers." };
    const [ve, vv] = vals as number[];
    return computeElectroporationHeating({ energyJ: ve, volumeUl: vv });
  }, [energyJ, volUl]);

  const scaleRes = useMemo(() => {
    const vals = [voltage, gap, targetGap].map(parseStrictFinite);
    const sv = srcVolUl.trim() === "" ? undefined : parseStrictFinite(srcVolUl);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Voltage and cuvette gaps must be finite." };
    if (sv === null) return { ok: false as const, error: "Source volume must be finite or blank." };
    const [sourceVoltageV, sourceGapMm, targetGapMm] = vals as number[];
    return computeCuvetteScaling({ sourceVoltageV, sourceGapMm, targetGapMm, sourceVolumeUl: sv });
  }, [voltage, gap, targetGap, srcVolUl]);

  const activeResult = tab === "field-tau" ? fieldRes : tab === "energy" ? heatRes : scaleRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Electroporation Field, τ, Heating & Cuvette Scaling"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="electro-insert-btn" onClick={() => onCreateTable(activeTable)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Electroporation calculators">
          {(
            [
              ["field-tau", "Field & τ"],
              ["energy", "Pulse Heating"],
              ["cuvette-scale", "Cuvette Scaling"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`electro-tab-${id}`}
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

        {tab === "field-tau" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Voltage (V)</span>
              <input value={voltage} onChange={(e) => setVoltage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Gap (mm)</span>
              <input data-testid="electro-gap" value={gap} onChange={(e) => setGap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Capacitance (µF)</span>
              <input value={cap} onChange={(e) => setCap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Resistance (Ω)</span>
              <input value={res} onChange={(e) => setRes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "energy" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pulse Energy (J)</span>
              <input value={energyJ} onChange={(e) => setEnergyJ(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sample Volume (µL)</span>
              <input value={volUl} onChange={(e) => setVolUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "cuvette-scale" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Source Voltage (V)</span>
              <input value={voltage} onChange={(e) => setVoltage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Source Gap (mm)</span>
              <input value={gap} onChange={(e) => setGap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Gap (mm)</span>
              <input value={targetGap} onChange={(e) => setTargetGap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Source Vol (µL)</span>
              <input value={srcVolUl} onChange={(e) => setSrcVolUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="electro-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {activeResult.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5" data-testid="electro-output">
            {tab === "field-tau" && fieldRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>E: {fieldRes.fieldKvCm.toFixed(1)} kV/cm</span>
                <span>τ: {fieldRes.tauMs.toFixed(2)} ms</span>
                <span>Energy: {fieldRes.energyJ.toFixed(2)} J</span>
              </div>
            )}
            {tab === "energy" && heatRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>ΔT: {heatRes.deltaTC.toFixed(2)} °C</span>
                <span>{heatRes.verdict}</span>
              </div>
            )}
            {tab === "cuvette-scale" && scaleRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>Target V: {scaleRes.targetVoltageV.toFixed(0)} V</span>
                <span>E: {scaleRes.fieldKvCm.toFixed(1)} kV/cm</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
