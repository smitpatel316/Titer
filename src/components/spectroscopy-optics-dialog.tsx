// Fluorescence FRET, Microscopy Resolution / Nyquist & Fluorophore DOL Dialog (Roadmap D4-19).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  FRET_PRESETS,
  computeDegreeOfLabeling,
  computeFret,
  computeMicroscopyResolution,
} from "../lib/spectroscopy-optics";

export function SpectroscopyOpticsDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"fret" | "micro" | "dol">("fret");

  // FRET state
  const [fretMode, setFretMode] = useState<"distance" | "photobleach">("distance");
  const [r0Nm, setR0Nm] = useState("4.9");
  const [rNm, setRNm] = useState("4.9");
  const [donorPre, setDonorPre] = useState("50");
  const [donorPost, setDonorPost] = useState("100");

  // Microscopy state
  const [modality, setModality] = useState<"widefield" | "confocal">("widefield");
  const [wavelengthNm, setWavelengthNm] = useState("520");
  const [na, setNa] = useState("1.4");
  const [refractiveIndex, setRefractiveIndex] = useState("1.515");

  // DOL state
  const [a280, setA280] = useState("1.0");
  const [aDye, setADye] = useState("1.0");
  const [protExt, setProtExt] = useState("210000");
  const [dyeExt, setDyeExt] = useState("73000");
  const [cf280, setCf280] = useState("0.11");
  const [pathLen, setPathLen] = useState("1.0");

  const fret = useMemo(
    () =>
      fretMode === "distance"
        ? computeFret({ mode: "distance", rNm: Number(rNm), r0Nm: Number(r0Nm) })
        : computeFret({
            mode: "photobleach",
            donorPre: Number(donorPre),
            donorPost: Number(donorPost),
            r0Nm: Number(r0Nm),
          }),
    [fretMode, rNm, r0Nm, donorPre, donorPost],
  );

  const micro = useMemo(
    () =>
      computeMicroscopyResolution({
        wavelengthNm: Number(wavelengthNm),
        na: Number(na),
        refractiveIndex: Number(refractiveIndex),
        modality,
      }),
    [wavelengthNm, na, refractiveIndex, modality],
  );

  const dol = useMemo(
    () =>
      computeDegreeOfLabeling({
        a280: Number(a280),
        aDye: Number(aDye),
        proteinExtinctionM: Number(protExt),
        dyeExtinctionM: Number(dyeExt),
        cf280: Number(cf280),
        pathLengthCm: Number(pathLen),
      }),
    [a280, aDye, protExt, dyeExt, cf280, pathLen],
  );

  const activeTable =
    tab === "fret" && !("error" in fret)
      ? fret.table
      : tab === "micro" && !("error" in micro)
        ? micro.table
        : tab === "dol" && !("error" in dol)
          ? dol.table
          : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="FRET, Microscopy Resolution & Dye Labeling Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="so-create-table" onClick={() => onCreateTable(activeTable)}>
            Create Optics Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div
          className="flex gap-1"
          role="tablist"
          tabIndex={-1}
          aria-label="Optics calculator"
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const idx = tabs.indexOf(document.activeElement as HTMLButtonElement);
            if (idx < 0) return;
            const next = tabs[(idx + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
            next.focus();
            next.click();
          }}
        >
          {(
            [
              ["fret", "FRET Efficiency"],
              ["micro", "Resolution & Nyquist"],
              ["dol", "Degree of Labeling (DOL)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`so-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "fret" && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <select
                value={fretMode}
                onChange={(e) => setFretMode(e.target.value as "distance" | "photobleach")}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="distance">Distance (r) → Efficiency (E)</option>
                <option value="photobleach">Acceptor Photobleach → E &amp; r</option>
              </select>
              <select
                value={r0Nm}
                onChange={(e) => setR0Nm(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                {!FRET_PRESETS.some((p) => String(p.r0Nm) === r0Nm) && (
                  <option value={r0Nm}>Custom R0={r0Nm} nm</option>
                )}
                {FRET_PRESETS.map((p) => (
                  <option key={p.id} value={String(p.r0Nm)}>
                    {p.label} (R0={p.r0Nm} nm)
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Förster R0 (nm)</span>
                <input
                  value={r0Nm}
                  onChange={(e) => setR0Nm(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              {fretMode === "distance" ? (
                <label className="flex flex-col gap-0.5 text-secondary">
                  <span>Distance r (nm)</span>
                  <input
                    value={rNm}
                    onChange={(e) => setRNm(e.target.value)}
                    className="rounded border border-separator bg-control px-2 py-1 text-primary"
                  />
                </label>
              ) : (
                <>
                  <label className="flex flex-col gap-0.5 text-secondary">
                    <span>F_pre</span>
                    <input
                      value={donorPre}
                      onChange={(e) => setDonorPre(e.target.value)}
                      className="rounded border border-separator bg-control px-2 py-1 text-primary"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-secondary">
                    <span>F_post</span>
                    <input
                      value={donorPost}
                      onChange={(e) => setDonorPost(e.target.value)}
                      className="rounded border border-separator bg-control px-2 py-1 text-primary"
                    />
                  </label>
                </>
              )}
            </div>
            {"error" in fret ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">
                {fret.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">FRET Efficiency</div>
                  <div data-testid="so-fret-eff" className="text-regular-strong text-primary">
                    {fret.efficiencyPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Distance (r)</div>
                  <div className="text-regular-strong text-primary">{fret.distanceNm.toFixed(2)} nm</div>
                </div>
              </div>
            )}
            {"error" in fret
              ? null
              : fret.warnings.map((w) => (
                  <div key={w} role="alert" className="rounded bg-control p-2 text-secondary">
                    {w}
                  </div>
                ))}
          </div>
        )}

        {tab === "micro" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Modality</span>
                <select
                  value={modality}
                  onChange={(e) => setModality(e.target.value as "widefield" | "confocal")}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  <option value="widefield">Widefield</option>
                  <option value="confocal">Confocal</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>λ (nm)</span>
                <input
                  value={wavelengthNm}
                  onChange={(e) => setWavelengthNm(e.target.value)}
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
                <span>Medium n</span>
                <input
                  value={refractiveIndex}
                  onChange={(e) => setRefractiveIndex(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {"error" in micro ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">
                {micro.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Abbe Lateral</div>
                  <div data-testid="so-abbe" className="text-regular-strong text-primary">
                    {micro.abbeLateralNm.toFixed(1)} nm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Rayleigh Lateral</div>
                  <div className="text-regular-strong text-primary">{micro.rayleighLateralNm.toFixed(1)} nm</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Nyquist Pixel</div>
                  <div className="text-regular-strong text-primary">{micro.nyquistLateralNm.toFixed(1)} nm</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Axial FWHM (z)</div>
                  <div data-testid="so-axial" className="text-regular-strong text-primary">
                    {micro.axialResolutionNm.toFixed(1)} nm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Nyquist Z-Step</div>
                  <div className="text-regular-strong text-primary">{micro.nyquistAxialNm.toFixed(1)} nm</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "dol" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>A280</span>
                <input
                  value={a280}
                  onChange={(e) => setA280(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>A_dye</span>
                <input
                  value={aDye}
                  onChange={(e) => setADye(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>CF280</span>
                <input
                  value={cf280}
                  onChange={(e) => setCf280(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>ε_protein (M⁻¹cm⁻¹)</span>
                <input
                  value={protExt}
                  onChange={(e) => setProtExt(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>ε_dye (M⁻¹cm⁻¹)</span>
                <input
                  value={dyeExt}
                  onChange={(e) => setDyeExt(e.target.value)}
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
            </div>
            {"error" in dol ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">
                {dol.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">DOL (dye:protein)</div>
                  <div data-testid="so-dol" className="text-regular-strong text-primary">
                    {dol.dol.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Protein (µM)</div>
                  <div className="text-regular-strong text-primary">{dol.proteinMicroMolar.toFixed(3)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Corrected A280</div>
                  <div className="text-regular-strong text-primary">{dol.a280Corrected.toFixed(4)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Dye (µM)</div>
                  <div className="text-regular-strong text-primary">{dol.dyeMicroMolar.toFixed(3)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Assessment</div>
                  <div className="text-regular-strong text-primary">{dol.assessment}</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
