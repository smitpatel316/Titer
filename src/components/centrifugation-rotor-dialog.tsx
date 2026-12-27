// Centrifugation (RCF/RPM), Ultracentrifuge k-Factor & Sucrose Gradient Dialog (Roadmap D4-26).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRcfRpm,
  computeRotorKFactor,
  computeSucroseGradient,
  parseStrictFinite,
} from "../lib/centrifugation-rotor";

export function CentrifugationRotorDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"rcf" | "kfactor" | "sucrose">("rcf");

  // Tab 1: RCF <-> RPM
  const [mode, setMode] = useState<"rpm-to-rcf" | "rcf-to-rpm">("rpm-to-rcf");
  const [speedVal, setSpeedVal] = useState("10000");
  const [rMax, setRMax] = useState("10");
  const [rMin, setRMin] = useState("5");

  // Tab 2: Rotor k-factor (SW 41 Ti defaults)
  const [kRpm, setKRpm] = useState("41000");
  const [kRMin, setKRMin] = useState("6.74");
  const [kRMax, setKRMax] = useState("15.31");
  const [svedbergs, setSvedbergs] = useState("80");
  const [refK, setRefK] = useState("200");
  const [refTime, setRefTime] = useState("120");

  // Tab 3: Sucrose density gradient
  const [percentWW, setPercentWW] = useState("20");
  const [finalVol, setFinalVol] = useState("100");

  const rcfRes = useMemo(() => {
    const val = parseStrictFinite(speedVal);
    const maxV = parseStrictFinite(rMax);
    const minV = rMin.trim() === "" ? undefined : parseStrictFinite(rMin);
    if (val === null || maxV === null || minV === null) {
      return { ok: false as const, error: "Speed/RCF and radii must be valid numbers." };
    }
    return computeRcfRpm({ mode, value: val, radiusMaxCm: maxV, radiusMinCm: minV });
  }, [mode, speedVal, rMax, rMin]);

  const kRes = useMemo(() => {
    const rpmV = parseStrictFinite(kRpm);
    const minV = parseStrictFinite(kRMin);
    const maxV = parseStrictFinite(kRMax);
    const sV = svedbergs.trim() === "" ? undefined : parseStrictFinite(svedbergs);
    const rkV = refK.trim() === "" ? undefined : parseStrictFinite(refK);
    const rtV = refTime.trim() === "" ? undefined : parseStrictFinite(refTime);
    if (rpmV === null || minV === null || maxV === null || sV === null || rkV === null || rtV === null) {
      return { ok: false as const, error: "Rotor k-factor inputs must be valid numbers." };
    }
    return computeRotorKFactor({
      rpm: rpmV,
      rMinCm: minV,
      rMaxCm: maxV,
      svedbergs: sV,
      refKFactor: rkV,
      refTimeMin: rtV,
    });
  }, [kRpm, kRMin, kRMax, svedbergs, refK, refTime]);

  const sucroseRes = useMemo(() => {
    const pV = parseStrictFinite(percentWW);
    const vV = parseStrictFinite(finalVol);
    if (pV === null || vV === null) {
      return { ok: false as const, error: "Sucrose % w/w and final volume must be valid numbers." };
    }
    return computeSucroseGradient({ percentWW: pV, finalVolumeMl: vV });
  }, [percentWW, finalVol]);

  const activeResult = tab === "rcf" ? rcfRes : tab === "kfactor" ? kRes : sucroseRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Centrifugation, Rotor k-Factor & Sucrose Gradient"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="cr-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Centrifugation calculator">
          {(
            [
              ["rcf", "RCF / RPM"],
              ["kfactor", "Rotor k-Factor"],
              ["sucrose", "Sucrose Gradient"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cr-tab-${id}`}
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

        {tab === "rcf" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Direction</span>
                <select
                  data-testid="cr-mode-select"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "rpm-to-rcf" | "rcf-to-rpm")}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  <option value="rpm-to-rcf">RPM → RCF</option>
                  <option value="rcf-to-rpm">RCF → RPM</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>{mode === "rpm-to-rcf" ? "RPM" : "RCF (×g)"}</span>
                <input
                  data-testid="cr-speed-input"
                  value={speedVal}
                  onChange={(e) => setSpeedVal(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>r_max (cm)</span>
                <input
                  data-testid="cr-rmax-input"
                  value={rMax}
                  onChange={(e) => setRMax(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>r_min (cm, opt.)</span>
                <input
                  data-testid="cr-rmin-input"
                  value={rMin}
                  onChange={(e) => setRMin(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!rcfRes.ok ? (
              <div role="alert" data-testid="cr-error" className="rounded bg-control p-2 text-support-red">
                {rcfRes.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">RPM</div>
                  <div data-testid="cr-rpm-out" className="text-regular-strong text-primary">
                    {rcfRes.rpm.toFixed(0)} RPM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">RCF (max)</div>
                  <div data-testid="cr-rcf-max" className="text-regular-strong text-primary">
                    {rcfRes.rcfMax.toFixed(0)} ×g
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">RCF (avg)</div>
                  <div className="text-regular-strong text-primary">
                    {rcfRes.rcfAvg !== null ? `${rcfRes.rcfAvg.toFixed(0)} ×g` : "—"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "kfactor" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>RPM</span>
                <input
                  data-testid="cr-k-rpm"
                  value={kRpm}
                  onChange={(e) => setKRpm(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>r_min (cm)</span>
                <input
                  value={kRMin}
                  onChange={(e) => setKRMin(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>r_max (cm)</span>
                <input
                  value={kRMax}
                  onChange={(e) => setKRMax(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Particle S (Svedberg)</span>
                <input
                  data-testid="cr-svedbergs"
                  value={svedbergs}
                  onChange={(e) => setSvedbergs(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Ref k-factor</span>
                <input
                  value={refK}
                  onChange={(e) => setRefK(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Ref Time (min)</span>
                <input
                  value={refTime}
                  onChange={(e) => setRefTime(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!kRes.ok ? (
              <div role="alert" data-testid="cr-error" className="rounded bg-control p-2 text-support-red">
                {kRes.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">k-Factor</div>
                  <div data-testid="cr-kfactor" className="text-regular-strong text-primary">
                    {kRes.kFactor.toFixed(1)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Pelleting Time</div>
                  <div data-testid="cr-pellet-time" className="text-regular-strong text-primary">
                    {kRes.pelletTimeHours !== null ? `${kRes.pelletTimeHours.toFixed(2)} h` : "—"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Converted Time</div>
                  <div className="text-regular-strong text-primary">
                    {kRes.convertedTimeMin !== null ? `${kRes.convertedTimeMin.toFixed(1)} min` : "—"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "sucrose" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Sucrose % w/w (0–65)</span>
                <input
                  data-testid="cr-sucrose-pct"
                  value={percentWW}
                  onChange={(e) => setPercentWW(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Final Volume (mL)</span>
                <input
                  data-testid="cr-sucrose-vol"
                  value={finalVol}
                  onChange={(e) => setFinalVol(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!sucroseRes.ok ? (
              <div role="alert" data-testid="cr-error" className="rounded bg-control p-2 text-support-red">
                {sucroseRes.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Density (20°C)</div>
                  <div data-testid="cr-density" className="text-regular-strong text-primary">
                    {sucroseRes.densityGPerMl.toFixed(3)} g/mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">% w/v</div>
                  <div className="text-regular-strong text-primary">
                    {sucroseRes.percentWV.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Molarity</div>
                  <div className="text-regular-strong text-primary">
                    {sucroseRes.molarityM.toFixed(3)} M
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Sucrose / Water</div>
                  <div className="text-regular-strong text-primary">
                    {sucroseRes.sucroseMassG.toFixed(1)} g / {sucroseRes.waterMassG.toFixed(1)} g
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
