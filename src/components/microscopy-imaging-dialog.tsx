// Microscopy Resolution, Nyquist Sampling & Photon SNR Dialog (Roadmap D4-27).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCameraSampling,
  computeImageSnr,
  computeOpticalResolution,
  parseStrictFinite,
  type OpticalModality,
} from "../lib/microscopy-imaging";

export function MicroscopyImagingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"res" | "cam" | "snr">("res");

  // Tab 1: Optical resolution
  const [modality, setModality] = useState<OpticalModality>("widefield");
  const [wavelength, setWavelength] = useState("520");
  const [na, setNa] = useState("1.4");
  const [refIndex, setRefIndex] = useState("1.515");

  // Tab 2: Camera sampling
  const [pixelUm, setPixelUm] = useState("6.5");
  const [objMag, setObjMag] = useState("60");
  const [tubeFactor, setTubeFactor] = useState("1.0");
  const [sensorW, setSensorW] = useState("2048");
  const [sensorH, setSensorH] = useState("2048");
  const [targetNyq, setTargetNyq] = useState("93");

  // Tab 3: Photon SNR
  const [signalP, setSignalP] = useState("400");
  const [bgP, setBgP] = useState("20");
  const [qe, setQe] = useState("0.82");
  const [readNoise, setReadNoise] = useState("1.6");
  const [darkCurr, setDarkCurr] = useState("0.05");
  const [exposure, setExposure] = useState("0.1");

  const resOut = useMemo(() => {
    const w = parseStrictFinite(wavelength);
    const nA = parseStrictFinite(na);
    const ri = parseStrictFinite(refIndex);
    if (w === null || nA === null || ri === null) {
      return { ok: false as const, error: "Wavelength, NA, and refractive index must be valid numbers." };
    }
    return computeOpticalResolution({ modality, wavelengthNm: w, na: nA, refractiveIndex: ri });
  }, [modality, wavelength, na, refIndex]);

  const camOut = useMemo(() => {
    const vals = [
      parseStrictFinite(pixelUm),
      parseStrictFinite(objMag),
      parseStrictFinite(tubeFactor),
      parseStrictFinite(sensorW),
      parseStrictFinite(sensorH),
      parseStrictFinite(targetNyq),
    ];
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All camera sampling inputs must be valid numbers." };
    }
    return computeCameraSampling({
      cameraPixelUm: vals[0]!,
      objectiveMag: vals[1]!,
      tubeLensFactor: vals[2]!,
      sensorWidthPx: vals[3]!,
      sensorHeightPx: vals[4]!,
      targetNyquistNm: vals[5]!,
    });
  }, [pixelUm, objMag, tubeFactor, sensorW, sensorH, targetNyq]);

  const snrOut = useMemo(() => {
    const vals = [
      parseStrictFinite(signalP),
      parseStrictFinite(bgP),
      parseStrictFinite(qe),
      parseStrictFinite(readNoise),
      parseStrictFinite(darkCurr),
      parseStrictFinite(exposure),
    ];
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All photon SNR inputs must be valid numbers." };
    }
    return computeImageSnr({
      signalPhotons: vals[0]!,
      backgroundPhotons: vals[1]!,
      quantumEfficiency: vals[2]!,
      readNoiseE: vals[3]!,
      darkCurrentEPerSec: vals[4]!,
      exposureSec: vals[5]!,
    });
  }, [signalP, bgP, qe, readNoise, darkCurr, exposure]);

  const activeResult = tab === "res" ? resOut : tab === "cam" ? camOut : snrOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Microscopy Resolution, Nyquist & Photon SNR"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="mi-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Microscopy calculator">
          {(
            [
              ["res", "Resolution"],
              ["cam", "Camera Nyquist"],
              ["snr", "Photon SNR"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mi-tab-${id}`}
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

        {tab === "res" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Modality</span>
                <select
                  data-testid="mi-modality"
                  value={modality}
                  onChange={(e) => setModality(e.target.value as OpticalModality)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  <option value="widefield">Widefield</option>
                  <option value="confocal">Confocal</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>λ (nm)</span>
                <input
                  value={wavelength}
                  onChange={(e) => setWavelength(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>NA</span>
                <input
                  value={na}
                  onChange={(e) => setNa(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Refractive Index (n)</span>
                <input
                  value={refIndex}
                  onChange={(e) => setRefIndex(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!resOut.ok ? (
              <div role="alert" data-testid="mi-error" className="rounded bg-control p-2 text-support-red">
                {resOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Abbe XY</div>
                  <div data-testid="mi-abbe" className="text-regular-strong text-primary">
                    {resOut.abbeXyNm.toFixed(1)} nm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Rayleigh XY</div>
                  <div className="text-regular-strong text-primary">
                    {resOut.rayleighXyNm.toFixed(1)} nm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Axial Z</div>
                  <div className="text-regular-strong text-primary">
                    {resOut.axialZNm.toFixed(1)} nm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Nyquist XY</div>
                  <div className="text-regular-strong text-primary">
                    {resOut.nyquistXyNm.toFixed(1)} nm
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "cam" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Camera Pixel (µm)</span>
                <input
                  value={pixelUm}
                  onChange={(e) => setPixelUm(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Objective Mag</span>
                <input
                  data-testid="mi-obj-mag"
                  value={objMag}
                  onChange={(e) => setObjMag(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Tube Lens Factor</span>
                <input
                  value={tubeFactor}
                  onChange={(e) => setTubeFactor(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Sensor Width (px)</span>
                <input
                  value={sensorW}
                  onChange={(e) => setSensorW(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Sensor Height (px)</span>
                <input
                  value={sensorH}
                  onChange={(e) => setSensorH(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target Nyquist (nm)</span>
                <input
                  value={targetNyq}
                  onChange={(e) => setTargetNyq(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!camOut.ok ? (
              <div role="alert" data-testid="mi-error" className="rounded bg-control p-2 text-support-red">
                {camOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Effective Pixel</div>
                  <div data-testid="mi-eff-px" className="text-regular-strong text-primary">
                    {camOut.effectivePixelNm.toFixed(1)} nm/px
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">FOV (µm)</div>
                  <div className="text-regular-strong text-primary">
                    {camOut.fovWidthUm.toFixed(1)} × {camOut.fovHeightUm.toFixed(1)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Nyquist Status</div>
                  <div data-testid="mi-nyq-status" className="text-regular-strong text-primary">
                    {camOut.status}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "snr" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Signal Photons</span>
                <input
                  data-testid="mi-signal"
                  value={signalP}
                  onChange={(e) => setSignalP(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Background Photons</span>
                <input
                  value={bgP}
                  onChange={(e) => setBgP(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>QE (0–1)</span>
                <input
                  value={qe}
                  onChange={(e) => setQe(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Read Noise (e⁻)</span>
                <input
                  value={readNoise}
                  onChange={(e) => setReadNoise(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Dark Current (e⁻/s)</span>
                <input
                  value={darkCurr}
                  onChange={(e) => setDarkCurr(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Exposure (s)</span>
                <input
                  value={exposure}
                  onChange={(e) => setExposure(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {!snrOut.ok ? (
              <div role="alert" data-testid="mi-error" className="rounded bg-control p-2 text-support-red">
                {snrOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">SNR</div>
                  <div data-testid="mi-snr" className="text-regular-strong text-primary">
                    {snrOut.snr.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">SNR (dB)</div>
                  <div className="text-regular-strong text-primary">
                    {snrOut.snrDb.toFixed(2)} dB
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Rose Criterion</div>
                  <div data-testid="mi-rose" className="text-regular-strong text-primary">
                    {snrOut.roseCriterionMet ? "Met" : "Below Rose (<5)"}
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
