// Fluorescence Anisotropy / Polarization, Kd & Perrin Hydrodynamics Dialog (Roadmap D4-79).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAnisotropyPolarization,
  computePerrinHydrodynamics,
  fitAnisotropyKd,
  parseAnisotropyCurveText,
  parseStrictFinite,
} from "../lib/fluorescence-anisotropy-calc";

const DEFAULT_CURVE = [
  "0, 0.040", "2, 0.049", "5, 0.061", "10, 0.078",
  "20, 0.105", "50, 0.145", "100, 0.171", "200, 0.186", "500, 0.195",
].join("\n");

export function FluorescenceAnisotropyDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"anisotropy" | "kd-fit" | "perrin">("anisotropy");

  const [iPar, setIPar] = useState("1500");
  const [iPerp, setIPerp] = useState("1000");
  const [gFac, setGFac] = useState("1.0");
  const [rFreeA, setRFreeA] = useState("0.04");
  const [rBoundA, setRBoundA] = useState("0.20");

  const [curveText, setCurveText] = useState(DEFAULT_CURVE);
  const [tracerNm, setTracerNm] = useState("5");

  const [tau, setTau] = useState("4.0");
  const [r0, setR0] = useState("0.35");
  const [rMeas, setRMeas] = useState("0.175");

  const anisoRes = useMemo(() => {
    const vals = [iPar, iPerp, gFac, rFreeA, rBoundA].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Intensities, G-factor, rFree, and rBound are required." };
    }
    const [ip, ix, g, rf, rb] = vals as number[];
    return computeAnisotropyPolarization({
      iParallel: ip,
      iPerp: ix,
      gFactor: g,
      rFree: rf,
      rBound: rb,
    });
  }, [iPar, iPerp, gFac, rFreeA, rBoundA]);

  const kdRes = useMemo(() => {
    const parsed = parseAnisotropyCurveText(curveText);
    if (!parsed.ok) return parsed;
    const lt = parseStrictFinite(tracerNm);
    const rf = parseStrictFinite(rFreeA);
    const rb = parseStrictFinite(rBoundA);
    if (lt === null || rf === null || rb === null) {
      return { ok: false as const, error: "Tracer [L], rFree, and rBound must be finite numbers." };
    }
    return fitAnisotropyKd({ points: parsed.points, tracerConcNm: lt, rFree: rf, rBound: rb });
  }, [curveText, tracerNm, rFreeA, rBoundA]);

  const perrinRes = useMemo(() => {
    const vals = [tau, r0, rMeas].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Lifetime τ, r₀, and measured r are required." };
    }
    const [vt, vr0, vrm] = vals as number[];
    return computePerrinHydrodynamics({ lifetimeNs: vt, r0: vr0, rMeasured: vrm });
  }, [tau, r0, rMeas]);

  const activeResult = tab === "anisotropy" ? anisoRes : tab === "kd-fit" ? kdRes : perrinRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Fluorescence Anisotropy, Kd Fit & Perrin Hydrodynamics"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="fa-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Fluorescence anisotropy calculators">
          {(
            [
              ["anisotropy", "r / mP / fb"],
              ["kd-fit", "Tight-Binding Kd"],
              ["perrin", "Perrin / Rh"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`fa-tab-${id}`}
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

        {tab === "anisotropy" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>I∥ (RFU)</span>
              <input data-testid="fa-ipar" value={iPar} onChange={(e) => setIPar(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>I⊥ (RFU)</span>
              <input data-testid="fa-iperp" value={iPerp} onChange={(e) => setIPerp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>G-factor</span>
              <input value={gFac} onChange={(e) => setGFac(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>r free</span>
              <input value={rFreeA} onChange={(e) => setRFreeA(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>r bound</span>
              <input value={rBoundA} onChange={(e) => setRBoundA(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "kd-fit" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Tracer [L] (nM)</span>
                <input data-testid="fa-tracer" value={tracerNm} onChange={(e) => setTracerNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>r free</span>
                <input value={rFreeA} onChange={(e) => setRFreeA(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>r bound</span>
                <input value={rBoundA} onChange={(e) => setRBoundA(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Titration curve ([Protein] nM, r)</span>
              <textarea data-testid="fa-curve" rows={4} value={curveText} onChange={(e) => setCurveText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}

        {tab === "perrin" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Lifetime τ (ns)</span>
              <input data-testid="fa-tau" value={tau} onChange={(e) => setTau(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Limiting r₀</span>
              <input data-testid="fa-r0" value={r0} onChange={(e) => setR0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Measured r</span>
              <input data-testid="fa-rmeas" value={rMeas} onChange={(e) => setRMeas(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="fa-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "anisotropy" && anisoRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Anisotropy (r)</div>
                  <div data-testid="fa-r" className="text-regular-strong text-primary">
                    {anisoRes.anisotropy.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Polarization (P)</div>
                  <div data-testid="fa-mp" className="text-regular-strong text-primary">
                    {anisoRes.polarizationMp.toFixed(1)} mP
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Bound Fraction</div>
                  <div className="text-regular-strong text-primary">
                    {anisoRes.boundFraction !== null ? `${(100 * anisoRes.boundFraction).toFixed(1)}%` : "—"}
                  </div>
                </div>
              </>
            )}
            {tab === "kd-fit" && kdRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Kd</div>
                  <div data-testid="fa-kd" className="text-regular-strong text-primary">
                    {kdRes.kdNm.toFixed(1)} nM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">R²</div>
                  <div className="text-regular-strong text-primary">
                    {kdRes.r2.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔmP Window</div>
                  <div className="text-regular-strong text-primary">
                    {kdRes.deltaMp.toFixed(0)} mP
                  </div>
                </div>
              </>
            )}
            {tab === "perrin" && perrinRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Corr. Time (θ)</div>
                  <div data-testid="fa-theta" className="text-regular-strong text-primary">
                    {perrinRes.thetaNs.toFixed(2)} ns
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Radius (Rh)</div>
                  <div className="text-regular-strong text-primary">
                    {perrinRes.rhNm.toFixed(2)} nm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Approx. MW</div>
                  <div className="text-regular-strong text-primary">
                    {perrinRes.approxMwKda.toFixed(1)} kDa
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
