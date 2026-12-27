// Enzyme Assay Prep, Specific Activity, Saturation & Stock Dilution Dialog (Roadmap D4-25).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEnzymeActivity,
  computeEnzymeDilution,
  computeSaturationPlan,
  parseStrictFinite,
} from "../lib/enzyme-assay-prep";

export function EnzymeAssayPrepDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"activity" | "saturation" | "dilution">("activity");

  // Tab 1: Activity & kcat
  const [deltaAbs, setDeltaAbs] = useState("0.0622");
  const [extinction, setExtinction] = useState("6220");
  const [pathLen, setPathLen] = useState("1");
  const [assayVol, setAssayVol] = useState("1");
  const [enzymeVol, setEnzymeVol] = useState("0.05");
  const [proteinConc, setProteinConc] = useState("0.5");
  const [mwKda, setMwKda] = useState("60");

  // Tab 2: Saturation plan
  const [km, setKm] = useState("50");
  const [kcat, setKcat] = useState("100");
  const [targetFrac, setTargetFrac] = useState("0.90");

  // Tab 3: Stock dilution
  const [stockConc, setStockConc] = useState("1000");
  const [targetConc, setTargetConc] = useState("50");
  const [finalVol, setFinalVol] = useState("200");
  const [unit, setUnit] = useState("nM");

  const activity = useMemo(() => {
    const vals = [
      parseStrictFinite(deltaAbs),
      parseStrictFinite(extinction),
      parseStrictFinite(pathLen),
      parseStrictFinite(assayVol),
      parseStrictFinite(enzymeVol),
      parseStrictFinite(proteinConc),
      parseStrictFinite(mwKda),
    ];
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All activity inputs must be valid numbers." };
    }
    return computeEnzymeActivity({
      deltaAbsPerMin: vals[0]!,
      extinctionM: vals[1]!,
      pathLengthCm: vals[2]!,
      assayVolumeMl: vals[3]!,
      enzymeVolumeMl: vals[4]!,
      proteinMgPerMl: vals[5]!,
      mwKda: vals[6]!,
    });
  }, [deltaAbs, extinction, pathLen, assayVol, enzymeVol, proteinConc, mwKda]);

  const saturation = useMemo(() => {
    const kmV = parseStrictFinite(km);
    const kcatV = parseStrictFinite(kcat);
    const fV = parseStrictFinite(targetFrac);
    if (kmV === null || kcatV === null || fV === null) {
      return { ok: false as const, error: "All saturation inputs must be valid numbers." };
    }
    return computeSaturationPlan({ kmMicroMolar: kmV, kcatPerSec: kcatV, targetFracVmax: fV });
  }, [km, kcat, targetFrac]);

  const dilution = useMemo(() => {
    const sV = parseStrictFinite(stockConc);
    const tV = parseStrictFinite(targetConc);
    const vV = parseStrictFinite(finalVol);
    if (sV === null || tV === null || vV === null) {
      return { ok: false as const, error: "All dilution inputs must be valid numbers." };
    }
    return computeEnzymeDilution({
      stockConc: sV,
      targetConc: tV,
      finalVolumeUl: vV,
      unit,
    });
  }, [stockConc, targetConc, finalVol, unit]);

  const activeResult =
    tab === "activity" ? activity : tab === "saturation" ? saturation : dilution;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Enzyme Assay Prep & Specific Activity Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="eap-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Enzyme assay calculator">
          {(
            [
              ["activity", "Activity & kcat"],
              ["saturation", "Substrate Saturation"],
              ["dilution", "Stock Dilution"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`eap-tab-${id}`}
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

        {tab === "activity" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>ΔA/min</span>
                <input
                  data-testid="eap-delta-abs"
                  value={deltaAbs}
                  onChange={(e) => setDeltaAbs(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>ε (M⁻¹cm⁻¹)</span>
                <input
                  data-testid="eap-extinction"
                  value={extinction}
                  onChange={(e) => setExtinction(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Path (cm)</span>
                <input
                  value={pathLen}
                  onChange={(e) => setPathLen(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Assay Vol (mL)</span>
                <input
                  value={assayVol}
                  onChange={(e) => setAssayVol(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Enzyme Vol (mL)</span>
                <input
                  value={enzymeVol}
                  onChange={(e) => setEnzymeVol(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Protein (mg/mL)</span>
                <input
                  value={proteinConc}
                  onChange={(e) => setProteinConc(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>MW (kDa)</span>
                <input
                  value={mwKda}
                  onChange={(e) => setMwKda(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!activity.ok ? (
              <div role="alert" data-testid="eap-error" className="rounded bg-control p-2 text-support-red">
                {activity.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Volumetric</div>
                  <div data-testid="eap-u-ml" className="text-regular-strong text-primary">
                    {activity.unitsPerMl.toFixed(3)} U/mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Specific Activity</div>
                  <div data-testid="eap-u-mg" className="text-regular-strong text-primary">
                    {activity.specificActivityUPerMg.toFixed(3)} U/mg
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">kcat</div>
                  <div data-testid="eap-kcat" className="text-regular-strong text-primary">
                    {activity.kcatPerSec.toFixed(3)} s⁻¹
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">SI Activity</div>
                  <div className="text-regular-strong text-primary">
                    {activity.mkatPerKg.toFixed(2)} mkat/kg
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "saturation" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Km (µM)</span>
                <input
                  data-testid="eap-km"
                  value={km}
                  onChange={(e) => setKm(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>kcat (s⁻¹)</span>
                <input
                  data-testid="eap-sat-kcat"
                  value={kcat}
                  onChange={(e) => setKcat(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target Fraction of Vmax</span>
                <input
                  data-testid="eap-target-frac"
                  value={targetFrac}
                  onChange={(e) => setTargetFrac(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!saturation.ok ? (
              <div role="alert" data-testid="eap-error" className="rounded bg-control p-2 text-support-red">
                {saturation.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Required [S]</div>
                  <div data-testid="eap-req-s" className="text-regular-strong text-primary">
                    {saturation.requiredSubstrateMicroMolar.toFixed(1)} µM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[S] / Km</div>
                  <div className="text-regular-strong text-primary">
                    {saturation.foldKm.toFixed(1)}×
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">kcat / Km</div>
                  <div data-testid="eap-eff" className="text-regular-strong text-primary">
                    {saturation.catalyticEfficiencyPerMPerSec.toExponential(2)} M⁻¹s⁻¹
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "dilution" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Stock Conc</span>
                <input
                  data-testid="eap-stock-conc"
                  value={stockConc}
                  onChange={(e) => setStockConc(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target Conc</span>
                <input
                  data-testid="eap-target-conc"
                  value={targetConc}
                  onChange={(e) => setTargetConc(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Final Vol (µL)</span>
                <input
                  data-testid="eap-final-vol"
                  value={finalVol}
                  onChange={(e) => setFinalVol(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Unit</span>
                <input
                  data-testid="eap-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!dilution.ok ? (
              <div role="alert" data-testid="eap-error" className="rounded bg-control p-2 text-support-red">
                {dilution.error}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">Stock Volume</div>
                    <div data-testid="eap-stock-vol" className="text-regular-strong text-primary">
                      {dilution.stockVolumeUl.toFixed(1)} µL
                    </div>
                  </div>
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">Buffer Volume</div>
                    <div data-testid="eap-buffer-vol" className="text-regular-strong text-primary">
                      {dilution.bufferVolumeUl.toFixed(1)} µL
                    </div>
                  </div>
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">Dilution Factor</div>
                    <div className="text-regular-strong text-primary">
                      {dilution.dilutionFactor.toFixed(1)}×
                    </div>
                  </div>
                </div>
                {dilution.lowPipetteVolumeWarning && (
                  <div data-testid="eap-low-vol-warning" className="rounded bg-control p-2 text-support-amber">
                    Low pipetting volume (&lt; 1 µL). Consider making an intermediate dilution first.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
