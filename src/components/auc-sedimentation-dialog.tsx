// Analytical Ultracentrifugation (AUC) Sedimentation Dialog (Roadmap D4-83).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFrictionalRatio,
  computeS20wCorrection,
  computeSvedbergMw,
  parseStrictFinite,
} from "../lib/auc-sedimentation-calc";

export function AucSedimentationDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"s20w" | "svedberg-mw" | "frictional">("s20w");

  const [sObs, setSObs] = useState("6.2");
  const [rhoB, setRhoB] = useState("1.005");
  const [etaB, setEtaB] = useState("1.02");
  const [vbar, setVbar] = useState("0.73");

  const [s20w, setS20w] = useState("6.5");
  const [d20w, setD20w] = useState("3.9");
  const [mwKda, setMwKda] = useState("150");

  const sRes = useMemo(() => {
    const vals = [sObs, rhoB, etaB, vbar].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "s_obs, buffer density, viscosity, and v̄ are required." };
    }
    const [so, rb, eb, vb] = vals as number[];
    return computeS20wCorrection({ sObsS: so, bufferDensityGMl: rb, bufferViscCp: eb, vbarMlG: vb });
  }, [sObs, rhoB, etaB, vbar]);

  const mwRes = useMemo(() => {
    const vals = [s20w, d20w, vbar].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "s₂₀,w, D₂₀,w, and v̄ are required." };
    }
    const [s, d, vb] = vals as number[];
    return computeSvedbergMw({ s20wS: s, d20wFick: d, vbarMlG: vb });
  }, [s20w, d20w, vbar]);

  const fRes = useMemo(() => {
    const vals = [mwKda, s20w, vbar].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "MW, s₂₀,w, and v̄ are required." };
    }
    const [m, s, vb] = vals as number[];
    return computeFrictionalRatio({ mwKda: m, s20wS: s, vbarMlG: vb });
  }, [mwKda, s20w, vbar]);

  const activeResult = tab === "s20w" ? sRes : tab === "svedberg-mw" ? mwRes : fRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="AUC Sedimentation (s₂₀,w, Svedberg MW & f/f₀)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="auc-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="AUC calculators">
          {(
            [
              ["s20w", "s₂₀,w Correction"],
              ["svedberg-mw", "Svedberg MW"],
              ["frictional", "Frictional Ratio"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`auc-tab-${id}`}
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

        {tab === "s20w" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>s_obs (S)</span>
              <input data-testid="auc-sobs" value={sObs} onChange={(e) => setSObs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ρ buffer (g/mL)</span>
              <input data-testid="auc-rho" value={rhoB} onChange={(e) => setRhoB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>η buffer (cP)</span>
              <input value={etaB} onChange={(e) => setEtaB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>v̄ (mL/g)</span>
              <input value={vbar} onChange={(e) => setVbar(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "svedberg-mw" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>s₂₀,w (S)</span>
              <input value={s20w} onChange={(e) => setS20w(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>D₂₀,w (Fick)</span>
              <input value={d20w} onChange={(e) => setD20w(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>v̄ (mL/g)</span>
              <input value={vbar} onChange={(e) => setVbar(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "frictional" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>MW (kDa)</span>
              <input value={mwKda} onChange={(e) => setMwKda(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>s₂₀,w (S)</span>
              <input value={s20w} onChange={(e) => setS20w(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>v̄ (mL/g)</span>
              <input value={vbar} onChange={(e) => setVbar(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="auc-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "s20w" && sRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">s₂₀,w</div>
                  <div data-testid="auc-s20w" className="text-regular-strong text-primary">
                    {sRes.s20wS.toFixed(2)} S
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Factor</div>
                  <div className="text-regular-strong text-primary">
                    {sRes.correctionFactor.toFixed(3)}×
                  </div>
                </div>
              </>
            )}
            {tab === "svedberg-mw" && mwRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Svedberg MW</div>
                  <div data-testid="auc-mw" className="text-regular-strong text-primary">
                    {mwRes.mwKda.toFixed(1)} kDa
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Stokes Rs</div>
                  <div className="text-regular-strong text-primary">
                    {mwRes.stokesRadiusNm.toFixed(2)} nm
                  </div>
                </div>
              </>
            )}
            {tab === "frictional" && fRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">f / f₀</div>
                  <div data-testid="auc-ff0" className="text-regular-strong text-primary">
                    {fRes.frictionalRatio.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Shape</div>
                  <div className="text-regular-strong text-primary">
                    {fRes.shapeClass}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">s_max</div>
                  <div className="text-regular-strong text-primary">
                    {fRes.sMaxS.toFixed(1)} S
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
