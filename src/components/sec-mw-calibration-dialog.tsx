// Size-Exclusion Chromatography (SEC) Calibration, Resolution & Loading Dialog (Roadmap D4-76).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeSecCalibration,
  computeSecLoading,
  computeSecResolution,
  parseSecStandardsText,
  parseStrictFinite,
} from "../lib/sec-mw-calibration-calc";

const DEFAULT_STDS = ["9.5, 669", "11.0, 440", "13.0, 158", "15.0, 44", "17.5, 13.7"].join("\n");

export function SecMwCalibrationDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"calibrate" | "resolution" | "loading">("calibrate");

  const [v0, setV0] = useState("8.0");
  const [vt, setVt] = useState("24.0");
  const [stdsText, setStdsText] = useState(DEFAULT_STDS);
  const [unkVe, setUnkVe] = useState("13.0");
  const [monoMw, setMonoMw] = useState("79");

  const [ve1, setVe1] = useState("12.0");
  const [w1, setW1] = useState("1.0");
  const [ve2, setVe2] = useState("14.0");
  const [w2, setW2] = useState("1.0");

  const [diamMm, setDiamMm] = useState("10");
  const [heightCm, setHeightCm] = useState("30");
  const [flowMlMin, setFlowMlMin] = useState("0.5");

  const calRes = useMemo(() => {
    const pv0 = parseStrictFinite(v0);
    const pvt = parseStrictFinite(vt);
    const punk = parseStrictFinite(unkVe);
    const pmono = monoMw.trim() === "" ? undefined : parseStrictFinite(monoMw);
    if (pv0 === null || pvt === null || punk === null || (monoMw.trim() !== "" && pmono === null)) {
      return { ok: false as const, error: "V0, Vt, unknown Ve, and optional monomer MW must be finite numbers." };
    }
    const parsed = parseSecStandardsText(stdsText);
    if (!parsed.ok) return parsed;
    return computeSecCalibration({
      voidVolMl: pv0,
      totalVolMl: pvt,
      standards: parsed.standards,
      unknownVeMl: punk,
      monomerMwKda: pmono ?? undefined,
    });
  }, [v0, vt, stdsText, unkVe, monoMw]);

  const resRes = useMemo(() => {
    const vals = [ve1, w1, ve2, w2, v0, vt].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All peak volumes, widths, V0, and Vt are required." };
    }
    const [a1, b1, a2, b2, av0, avt] = vals as number[];
    return computeSecResolution({
      ve1Ml: a1,
      w1Ml: b1,
      ve2Ml: a2,
      w2Ml: b2,
      voidVolMl: av0,
      totalVolMl: avt,
    });
  }, [ve1, w1, ve2, w2, v0, vt]);

  const loadRes = useMemo(() => {
    const vals = [diamMm, heightCm, flowMlMin].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Column diameter, height, and flow rate are required." };
    }
    const [d, h, f] = vals as number[];
    return computeSecLoading({ diameterMm: d, heightCm: h, flowRateMlMin: f });
  }, [diamMm, heightCm, flowMlMin]);

  const activeResult = tab === "calibrate" ? calRes : tab === "resolution" ? resRes : loadRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="SEC MW Calibration, Resolution & Column Loading"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="sec-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="SEC calculators">
          {(
            [
              ["calibrate", "MW Calibration"],
              ["resolution", "Peak Resolution"],
              ["loading", "Column Loading"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`sec-tab-${id}`}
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

        {tab === "calibrate" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-4 gap-2">
              <label className="flex flex-col gap-1 text-secondary">
                <span>V₀ (mL)</span>
                <input data-testid="sec-v0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Vₜ (mL)</span>
                <input data-testid="sec-vt" value={vt} onChange={(e) => setVt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Unknown Ve (mL)</span>
                <input data-testid="sec-unk" value={unkVe} onChange={(e) => setUnkVe(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Monomer MW (kDa)</span>
                <input data-testid="sec-mono" value={monoMw} onChange={(e) => setMonoMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Standards (Ve mL, MW kDa)</span>
              <textarea data-testid="sec-stds" rows={4} value={stdsText} onChange={(e) => setStdsText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}

        {tab === "resolution" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ve₁ (mL)</span>
              <input data-testid="sec-ve1" value={ve1} onChange={(e) => setVe1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Width₁ (mL)</span>
              <input data-testid="sec-w1" value={w1} onChange={(e) => setW1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ve₂ (mL)</span>
              <input data-testid="sec-ve2" value={ve2} onChange={(e) => setVe2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Width₂ (mL)</span>
              <input data-testid="sec-w2" value={w2} onChange={(e) => setW2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "loading" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Diameter (mm)</span>
              <input data-testid="sec-diam" value={diamMm} onChange={(e) => setDiamMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Bed Height (cm)</span>
              <input data-testid="sec-height" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Flow Rate (mL/min)</span>
              <input data-testid="sec-flow" value={flowMlMin} onChange={(e) => setFlowMlMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="sec-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "calibrate" && calRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Predicted MW</div>
                  <div data-testid="sec-mw" className="text-regular-strong text-primary">
                    {calRes.predictedMwKda.toFixed(1)} kDa
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">R²</div>
                  <div className="text-regular-strong text-primary">
                    {calRes.r2.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Oligomer Ratio</div>
                  <div data-testid="sec-oligo" className="text-regular-strong text-primary">
                    {calRes.oligomerRatio !== null ? `${calRes.oligomerRatio.toFixed(2)}×` : "—"}
                  </div>
                </div>
              </>
            )}
            {tab === "resolution" && resRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">USP Rs</div>
                  <div data-testid="sec-rs" className="text-regular-strong text-primary">
                    {resRes.resolution.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Selectivity α</div>
                  <div className="text-regular-strong text-primary">
                    {resRes.selectivity.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Status</div>
                  <div className="text-regular-strong text-primary">
                    {resRes.baselineSeparated ? "Baseline" : "Partial"}
                  </div>
                </div>
              </>
            )}
            {tab === "loading" && loadRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Column Vol (CV)</div>
                  <div data-testid="sec-cv" className="text-regular-strong text-primary">
                    {loadRes.columnVolMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">2% Analytical</div>
                  <div className="text-regular-strong text-primary">
                    {loadRes.analyticalLoadMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Linear Velocity</div>
                  <div className="text-regular-strong text-primary">
                    {loadRes.linearVelocityCmH.toFixed(1)} cm/h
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
