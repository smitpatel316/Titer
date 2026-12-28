// Differential Scanning Fluorimetry (DSF) Thermal Shift Dialog (Roadmap D4-82).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDeltaTmShift,
  computeDsfMeltTm,
  computeDsfVanthoff,
  parseDsfCurveText,
  parseStrictFinite,
} from "../lib/thermal-shift-dsf-calc";

const DEFAULT_CURVE = [
  "45, 100", "48, 104", "51, 120", "53, 175",
  "55, 350", "57, 525", "59, 580", "62, 596", "65, 600",
].join("\n");

export function ThermalShiftDsfDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"melt-tm" | "delta-tm" | "vanthoff">("melt-tm");

  const [curveText, setCurveText] = useState(DEFAULT_CURVE);

  const [apoTm, setApoTm] = useState("55.0");
  const [ligTm, setLigTm] = useState("60.5");
  const [ligConc, setLigConc] = useState("10");

  const [vhTm, setVhTm] = useState("55.0");
  const [vhSlope, setVhSlope] = useState("1.5");

  const meltRes = useMemo(() => {
    const parsed = parseDsfCurveText(curveText);
    if (!parsed.ok) return parsed;
    return computeDsfMeltTm({ points: parsed.points });
  }, [curveText]);

  const dtRes = useMemo(() => {
    const vals = [apoTm, ligTm, ligConc].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Apo Tm, ligand Tm, and concentration are required." };
    }
    const [a, l, c] = vals as number[];
    return computeDeltaTmShift({ apoTmC: a, ligandTmC: l, ligandConcUm: c });
  }, [apoTm, ligTm, ligConc]);

  const vhRes = useMemo(() => {
    const vals = [vhTm, vhSlope].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Tm and slope factor k are required." };
    }
    const [t, k] = vals as number[];
    return computeDsfVanthoff({ tmC: t, slopeK: k });
  }, [vhTm, vhSlope]);

  const activeResult = tab === "melt-tm" ? meltRes : tab === "delta-tm" ? dtRes : vhRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="DSF Thermal Shift (Tm, ΔTm & van 't Hoff)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="dsf-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="DSF calculators">
          {(
            [
              ["melt-tm", "Boltzmann Tm"],
              ["delta-tm", "ΔTm Shift"],
              ["vanthoff", "van 't Hoff"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`dsf-tab-${id}`}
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

        {tab === "melt-tm" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Melt curve (temp °C, fluorescence RFU)</span>
            <textarea data-testid="dsf-curve" rows={5} value={curveText} onChange={(e) => setCurveText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
          </label>
        )}

        {tab === "delta-tm" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Apo Tm (°C)</span>
              <input value={apoTm} onChange={(e) => setApoTm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ligand Tm (°C)</span>
              <input value={ligTm} onChange={(e) => setLigTm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ligand (µM)</span>
              <input data-testid="dsf-conc" value={ligConc} onChange={(e) => setLigConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "vanthoff" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Tm (°C)</span>
              <input value={vhTm} onChange={(e) => setVhTm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Slope k (°C)</span>
              <input data-testid="dsf-slope" value={vhSlope} onChange={(e) => setVhSlope(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="dsf-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "melt-tm" && meltRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Boltzmann Tm</div>
                  <div data-testid="dsf-tm" className="text-regular-strong text-primary">
                    {meltRes.tmBoltzmannC.toFixed(1)} °C
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Deriv. Peak</div>
                  <div className="text-regular-strong text-primary">
                    {meltRes.tmDerivativeC.toFixed(1)} °C
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">R²</div>
                  <div className="text-regular-strong text-primary">
                    {meltRes.r2.toFixed(4)}
                  </div>
                </div>
              </>
            )}
            {tab === "delta-tm" && dtRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔTm</div>
                  <div data-testid="dsf-dtm" className="text-regular-strong text-primary">
                    +{dtRes.deltaTmC.toFixed(1)} °C
                  </div>
                </div>
                <div className="rounded bg-control p-2 col-span-2">
                  <div className="text-secondary">Classification</div>
                  <div className="text-regular-strong text-primary">
                    {dtRes.classification}
                  </div>
                </div>
              </>
            )}
            {tab === "vanthoff" && vhRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔHu (kJ/mol)</div>
                  <div data-testid="dsf-dh" className="text-regular-strong text-primary">
                    {vhRes.deltaHKjMol.toFixed(0)} kJ/mol
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔHu (kcal/mol)</div>
                  <div className="text-regular-strong text-primary">
                    {vhRes.deltaHKcalMol.toFixed(0)} kcal/mol
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔSu</div>
                  <div className="text-regular-strong text-primary">
                    {vhRes.deltaSJMolK.toFixed(0)} J/(mol·K)
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
