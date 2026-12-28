// HPLC/UHPLC Gradient Method Scaling, Dwell Volume & Mobile Phase Prep Dialog (Roadmap D4-81).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDwellVolume,
  computeGradientScale,
  computeMobilePhasePrep,
  parseStrictFinite,
} from "../lib/chromatography-gradient-calc";

export function ChromatographyGradientDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"scale" | "dwell" | "mobile-phase">("scale");

  const [l1, setL1] = useState("150");
  const [id1, setId1] = useState("4.6");
  const [dp1, setDp1] = useState("5.0");
  const [f1, setF1] = useState("1.0");
  const [tg1, setTg1] = useState("20");
  const [vinj1, setVinj1] = useState("20");
  const [l2, setL2] = useState("50");
  const [id2, setId2] = useState("2.1");
  const [dp2, setDp2] = useState("1.7");

  const [dwell, setDwell] = useState("0.5");
  const [startB, setStartB] = useState("5");
  const [endB, setEndB] = useState("95");

  const [totVol, setTotVol] = useState("1000");
  const [orgPct, setOrgPct] = useState("50");
  const [orgType, setOrgType] = useState<"ACN" | "MeOH">("ACN");
  const [bufMm, setBufMm] = useState("10");
  const [saltMw, setSaltMw] = useState("77.08");

  const scaleRes = useMemo(() => {
    const vals = [l1, id1, dp1, f1, tg1, vinj1, l2, id2, dp2].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All column transfer parameters must be finite numbers." };
    }
    const [a, b, c, d, e, f, g, h, i] = vals as number[];
    return computeGradientScale({
      len1Mm: a, id1Mm: b, dp1Um: c, flow1MlMin: d, gradTime1Min: e, injVol1Ul: f,
      len2Mm: g, id2Mm: h, dp2Um: i,
    });
  }, [l1, id1, dp1, f1, tg1, vinj1, l2, id2, dp2]);

  const dwellRes = useMemo(() => {
    const vals = [dwell, l1, id1, f1, startB, endB, tg1].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All dwell volume parameters must be finite numbers." };
    }
    const [vd, vl, vid, vf, sb, eb, tg] = vals as number[];
    return computeDwellVolume({
      dwellVolMl: vd, lenMm: vl, idMm: vid, flowMlMin: vf, startPctB: sb, endPctB: eb, gradTimeMin: tg,
    });
  }, [dwell, l1, id1, f1, startB, endB, tg1]);

  const mpRes = useMemo(() => {
    const vals = [totVol, orgPct, bufMm, saltMw].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All mobile-phase parameters must be finite numbers." };
    }
    const [vt, op, bm, mw] = vals as number[];
    return computeMobilePhasePrep({
      totalVolMl: vt, organicPct: op, organicType: orgType, bufferMm: bm, saltMwGmol: mw,
    });
  }, [totVol, orgPct, orgType, bufMm, saltMw]);

  const activeResult = tab === "scale" ? scaleRes : tab === "dwell" ? dwellRes : mpRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="HPLC/UHPLC Gradient Scaling, Dwell & Mobile Phase"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="grad-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="HPLC gradient calculators">
          {(
            [
              ["scale", "Geometric Scale"],
              ["dwell", "Dwell & Slope"],
              ["mobile-phase", "Mobile Phase"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`grad-tab-${id}`}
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

        {tab === "scale" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>L₁ / ID₁ / dp₁ (mm, mm, µm)</span>
              <div className="flex gap-1">
                <input value={l1} onChange={(e) => setL1(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
                <input value={id1} onChange={(e) => setId1(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
                <input value={dp1} onChange={(e) => setDp1(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
              </div>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>F₁ / tG₁ / Vinj₁</span>
              <div className="flex gap-1">
                <input data-testid="grad-f1" value={f1} onChange={(e) => setF1(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
                <input value={tg1} onChange={(e) => setTg1(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
                <input value={vinj1} onChange={(e) => setVinj1(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
              </div>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>L₂ / ID₂ / dp₂ (mm, mm, µm)</span>
              <div className="flex gap-1">
                <input value={l2} onChange={(e) => setL2(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
                <input value={id2} onChange={(e) => setId2(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
                <input value={dp2} onChange={(e) => setDp2(e.target.value)} className="w-full rounded border border-separator bg-control px-1.5 py-1 text-primary" />
              </div>
            </label>
          </div>
        )}

        {tab === "dwell" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dwell Vol (mL)</span>
              <input data-testid="grad-dwell" value={dwell} onChange={(e) => setDwell(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Start %B</span>
              <input value={startB} onChange={(e) => setStartB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>End %B</span>
              <input value={endB} onChange={(e) => setEndB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "mobile-phase" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Vol (mL)</span>
              <input value={totVol} onChange={(e) => setTotVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Organic (%)</span>
              <input data-testid="grad-orgpct" value={orgPct} onChange={(e) => setOrgPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Solvent</span>
              <select value={orgType} onChange={(e) => setOrgType(e.target.value as "ACN" | "MeOH")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                <option value="ACN">ACN</option>
                <option value="MeOH">MeOH</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Buffer (mM)</span>
              <input value={bufMm} onChange={(e) => setBufMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Salt MW (g/mol)</span>
              <input value={saltMw} onChange={(e) => setSaltMw(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="grad-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "scale" && scaleRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Scaled Flow (F₂)</div>
                  <div data-testid="grad-f2" className="text-regular-strong text-primary">
                    {scaleRes.flow2MlMin.toFixed(3)} mL/min
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Scaled tG₂</div>
                  <div className="text-regular-strong text-primary">
                    {scaleRes.gradTime2Min.toFixed(2)} min
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Pressure Ratio</div>
                  <div className="text-regular-strong text-primary">
                    {scaleRes.pressureRatio.toFixed(2)}×
                  </div>
                </div>
              </>
            )}
            {tab === "dwell" && dwellRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Dwell Time (tD)</div>
                  <div data-testid="grad-td" className="text-regular-strong text-primary">
                    {dwellRes.dwellTimeMin.toFixed(2)} min
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Void Vol (VM)</div>
                  <div className="text-regular-strong text-primary">
                    {dwellRes.columnVoidVolMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Slope</div>
                  <div className="text-regular-strong text-primary">
                    {dwellRes.slopePctBPerCv.toFixed(2)} %B/CV
                  </div>
                </div>
              </>
            )}
            {tab === "mobile-phase" && mpRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">{mpRes.organicType} Vol</div>
                  <div data-testid="grad-orgvol" className="text-regular-strong text-primary">
                    {mpRes.organicVolMl.toFixed(0)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Salt Mass</div>
                  <div className="text-regular-strong text-primary">
                    {mpRes.saltMassMg.toFixed(1)} mg
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Est. Viscosity</div>
                  <div className="text-regular-strong text-primary">
                    {mpRes.estViscosityCp.toFixed(2)} cP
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
