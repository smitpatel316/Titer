// Electrophysiology Patch-Clamp & Cable-Theory Dialog (Roadmap D4-29).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCableTheory,
  computeMembraneRC,
  computeVoltageClampError,
  parseStrictFinite,
} from "../lib/electrophysiology-patch";

export function ElectrophysiologyPatchDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"vc" | "rc" | "cable">("vc");

  // Tab 1: Voltage-clamp error
  const [vCmd, setVCmd] = useState("-20");
  const [vLjp, setVLjp] = useState("10");
  const [vRev, setVRev] = useState("-80");
  const [iClamp, setIClamp] = useState("500");
  const [rsVc, setRsVc] = useState("15");
  const [compPct, setCompPct] = useState("70");

  // Tab 2: Membrane RC
  const [rmMOhm, setRmMOhm] = useState("200");
  const [cmPf, setCmPf] = useState("25");
  const [rsRc, setRsRc] = useState("10");
  const [specCm, setSpecCm] = useState("1.0");

  // Tab 3: Rall Cable Theory
  const [diam, setDiam] = useState("2.0");
  const [rmSpec, setRmSpec] = useState("20000");
  const [riSpec, setRiSpec] = useState("150");
  const [dist, setDist] = useState("200");

  const vcOut = useMemo(() => {
    const vals = [vCmd, vLjp, vRev, iClamp, rsVc, compPct].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All voltage-clamp inputs must be valid numbers." };
    }
    return computeVoltageClampError({
      vCmdMv: vals[0]!,
      vLjpMv: vals[1]!,
      vRevMv: vals[2]!,
      iClampPa: vals[3]!,
      rsMOhm: vals[4]!,
      compPct: vals[5]!,
    });
  }, [vCmd, vLjp, vRev, iClamp, rsVc, compPct]);

  const rcOut = useMemo(() => {
    const vals = [rmMOhm, cmPf, rsRc, specCm].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All membrane RC inputs must be valid numbers." };
    }
    return computeMembraneRC({
      rmMOhm: vals[0]!,
      cmPf: vals[1]!,
      rsMOhm: vals[2]!,
      specificCmUfPerCm2: vals[3]!,
    });
  }, [rmMOhm, cmPf, rsRc, specCm]);

  const cableOut = useMemo(() => {
    const vals = [diam, rmSpec, riSpec, dist].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All cable theory inputs must be valid numbers." };
    }
    return computeCableTheory({
      diameterUm: vals[0]!,
      rmSpecificOhmCm2: vals[1]!,
      riSpecificOhmCm: vals[2]!,
      distanceUm: vals[3]!,
    });
  }, [diam, rmSpec, riSpec, dist]);

  const activeResult = tab === "vc" ? vcOut : tab === "rc" ? rcOut : cableOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Electrophysiology Patch-Clamp & Cable Theory"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ep-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Electrophysiology calculator">
          {(
            [
              ["vc", "Voltage-Clamp Error"],
              ["rc", "Membrane RC"],
              ["cable", "Cable Theory"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ep-tab-${id}`}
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

        {tab === "vc" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>V_cmd (mV)</span>
                <input value={vCmd} onChange={(e) => setVCmd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>LJP (mV)</span>
                <input value={vLjp} onChange={(e) => setVLjp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>V_rev (mV)</span>
                <input value={vRev} onChange={(e) => setVRev(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>I_clamp (pA)</span>
                <input value={iClamp} onChange={(e) => setIClamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>R_s (MΩ)</span>
                <input value={rsVc} onChange={(e) => setRsVc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Comp (%)</span>
                <input data-testid="ep-comp" value={compPct} onChange={(e) => setCompPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {!vcOut.ok ? (
              <div role="alert" data-testid="ep-error" className="rounded bg-control p-2 text-support-red">
                {vcOut.error}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">True V_mem</div>
                    <div data-testid="ep-vmem" className="text-regular-strong text-primary">
                      {vcOut.vMemTrueMv.toFixed(2)} mV
                    </div>
                  </div>
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">R_s Drop</div>
                    <div className="text-regular-strong text-primary">
                      {vcOut.vDropMv.toFixed(2)} mV
                    </div>
                  </div>
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">Conductance</div>
                    <div className="text-regular-strong text-primary">
                      {vcOut.chordConductanceNs !== null ? `${vcOut.chordConductanceNs.toFixed(2)} nS` : "—"}
                    </div>
                  </div>
                </div>
                {vcOut.clampErrorWarning && (
                  <div data-testid="ep-clamp-warning" className="rounded bg-control p-2 text-support-amber">
                    Series resistance voltage error exceeds 5 mV. Increase R_s compensation.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === "rc" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>R_m (MΩ)</span>
                <input value={rmMOhm} onChange={(e) => setRmMOhm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>C_m (pF)</span>
                <input data-testid="ep-cm" value={cmPf} onChange={(e) => setCmPf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>R_s (MΩ)</span>
                <input value={rsRc} onChange={(e) => setRsRc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>c_m (µF/cm²)</span>
                <input value={specCm} onChange={(e) => setSpecCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {!rcOut.ok ? (
              <div role="alert" data-testid="ep-error" className="rounded bg-control p-2 text-support-red">
                {rcOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">τ_m</div>
                  <div data-testid="ep-taum" className="text-regular-strong text-primary">
                    {rcOut.tauMembraneMs.toFixed(2)} ms
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Clamp f_c</div>
                  <div className="text-regular-strong text-primary">
                    {rcOut.cutoffHz.toFixed(1)} Hz
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Surface Area</div>
                  <div className="text-regular-strong text-primary">
                    {rcOut.surfaceAreaUm2.toFixed(0)} µm²
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "cable" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Diameter (µm)</span>
                <input data-testid="ep-diam" value={diam} onChange={(e) => setDiam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>R_m (Ω·cm²)</span>
                <input value={rmSpec} onChange={(e) => setRmSpec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>R_i (Ω·cm)</span>
                <input value={riSpec} onChange={(e) => setRiSpec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Distance (µm)</span>
                <input value={dist} onChange={(e) => setDist(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {!cableOut.ok ? (
              <div role="alert" data-testid="ep-error" className="rounded bg-control p-2 text-support-red">
                {cableOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Space Constant (λ)</div>
                  <div data-testid="ep-lambda" className="text-regular-strong text-primary">
                    {cableOut.lambdaUm.toFixed(1)} µm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Voltage Remaining</div>
                  <div className="text-regular-strong text-primary">
                    {cableOut.attenuationPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">R_∞</div>
                  <div className="text-regular-strong text-primary">
                    {cableOut.rInfMOhm.toFixed(1)} MΩ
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
