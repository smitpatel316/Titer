// HPLC-to-UHPLC Method Transfer Dialog (Roadmap D4-54).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDwellDelay,
  computeGeometricScale,
  computeUspSuitability,
  parseStrictFinite,
} from "../lib/hplc-method-transfer";

export function HplcMethodTransferDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"scale" | "usp" | "dwell">("scale");

  // Scale state (classic 150x4.6 mm 5um -> 50x2.1 mm 1.7um)
  const [l1, setL1] = useState("150");
  const [d1, setD1] = useState("4.6");
  const [dp1, setDp1] = useState("5");
  const [f1, setF1] = useState("1.0");
  const [inj1, setInj1] = useState("20");
  const [tg1, setTg1] = useState("20");
  const [l2, setL2] = useState("50");
  const [d2, setD2] = useState("2.1");
  const [dp2, setDp2] = useState("1.7");

  // USP suitability state
  const [t0, setT0] = useState("1.0");
  const [tr1, setTr1] = useState("4.2");
  const [tr2, setTr2] = useState("5.0");
  const [w1, setW1] = useState("0.22");
  const [w2, setW2] = useState("0.24");
  const [w50, setW50] = useState("0.14");

  // Dwell state
  const [lenD, setLenD] = useState("150");
  const [diaD, setDiaD] = useState("4.6");
  const [epsD, setEpsD] = useState("0.68");
  const [flowD, setFlowD] = useState("1.0");
  const [vDwell, setVDwell] = useState("1.2");

  const scaleRes = useMemo(() => {
    const vals = [l1, d1, dp1, f1, inj1, tg1, l2, d2, dp2].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All geometric scaling fields are required." };
    }
    const [vl1, vd1, vdp1, vf1, vinj1, vtg1, vl2, vd2, vdp2] = vals as number[];
    return computeGeometricScale({
      l1Mm: vl1,
      d1Mm: vd1,
      dp1Um: vdp1,
      flow1MlMin: vf1,
      inj1Ul: vinj1,
      gradTime1Min: vtg1,
      l2Mm: vl2,
      d2Mm: vd2,
      dp2Um: vdp2,
    });
  }, [l1, d1, dp1, f1, inj1, tg1, l2, d2, dp2]);

  const uspRes = useMemo(() => {
    const vals = [t0, tr1, tr2, w1, w2, w50].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All USP suitability fields are required." };
    }
    const [vt0, vtr1, vtr2, vw1, vw2, vw50] = vals as number[];
    return computeUspSuitability({
      t0Min: vt0,
      tR1Min: vtr1,
      tR2Min: vtr2,
      w1Min: vw1,
      w2Min: vw2,
      w50Min: vw50,
    });
  }, [t0, tr1, tr2, w1, w2, w50]);

  const dwellRes = useMemo(() => {
    const vals = [lenD, diaD, epsD, flowD, vDwell].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All dwell delay fields are required." };
    }
    const [vl, vd, ve, vf, vv] = vals as number[];
    return computeDwellDelay({
      lengthMm: vl,
      diameterMm: vd,
      porosity: ve,
      flowMlMin: vf,
      dwellVolMl: vv,
    });
  }, [lenD, diaD, epsD, flowD, vDwell]);

  const activeResult = tab === "scale" ? scaleRes : tab === "usp" ? uspRes : dwellRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="HPLC-to-UHPLC Method Transfer Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="hplc-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="HPLC method transfer calculators">
          {(
            [
              ["scale", "USP <621> Scale"],
              ["usp", "USP Suitability"],
              ["dwell", "Dwell Delay"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hplc-tab-${id}`}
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
              <span>L1 (mm)</span>
              <input data-testid="hplc-l1" value={l1} onChange={(e) => setL1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>d1 (mm)</span>
              <input data-testid="hplc-d1" value={d1} onChange={(e) => setD1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>dp1 (µm)</span>
              <input data-testid="hplc-dp1" value={dp1} onChange={(e) => setDp1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>F1 (mL/min)</span>
              <input data-testid="hplc-f1" value={f1} onChange={(e) => setF1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Vinj1 (µL)</span>
              <input data-testid="hplc-inj1" value={inj1} onChange={(e) => setInj1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>tGrad1 (min)</span>
              <input data-testid="hplc-tg1" value={tg1} onChange={(e) => setTg1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>L2 (mm)</span>
              <input data-testid="hplc-l2" value={l2} onChange={(e) => setL2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>d2 (mm)</span>
              <input data-testid="hplc-d2" value={d2} onChange={(e) => setD2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>dp2 (µm)</span>
              <input data-testid="hplc-dp2" value={dp2} onChange={(e) => setDp2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "usp" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>t0 (min)</span>
              <input data-testid="hplc-t0" value={t0} onChange={(e) => setT0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>tR1 (min)</span>
              <input data-testid="hplc-tr1" value={tr1} onChange={(e) => setTr1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>tR2 (min)</span>
              <input data-testid="hplc-tr2" value={tr2} onChange={(e) => setTr2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>W1 base (min)</span>
              <input data-testid="hplc-w1" value={w1} onChange={(e) => setW1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>W2 base (min)</span>
              <input data-testid="hplc-w2" value={w2} onChange={(e) => setW2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>W50 peak 2 (min)</span>
              <input data-testid="hplc-w50" value={w50} onChange={(e) => setW50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "dwell" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Length (mm)</span>
              <input data-testid="hplc-len-d" value={lenD} onChange={(e) => setLenD(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ID (mm)</span>
              <input data-testid="hplc-dia-d" value={diaD} onChange={(e) => setDiaD(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Porosity (ε)</span>
              <input data-testid="hplc-eps-d" value={epsD} onChange={(e) => setEpsD(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Flow (mL/min)</span>
              <input data-testid="hplc-flow-d" value={flowD} onChange={(e) => setFlowD(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dwell Vol (mL)</span>
              <input data-testid="hplc-vdwell" value={vDwell} onChange={(e) => setVDwell(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="hplc-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "scale" && scaleRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Scaled Flow (F2)</div>
                  <div data-testid="hplc-f2" className="text-regular-strong text-primary">
                    {scaleRes.scaledFlowMlMin.toFixed(3)} mL/min
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Scaled Injection</div>
                  <div data-testid="hplc-inj2" className="text-regular-strong text-primary">
                    {scaleRes.scaledInjUl.toFixed(2)} µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">L/dp Change</div>
                  <div data-testid="hplc-ldp" className="text-regular-strong text-primary">
                    {scaleRes.ldpChangePct >= 0 ? "+" : ""}
                    {scaleRes.ldpChangePct.toFixed(1)}% ({scaleRes.usp621Compliant ? "Pass" : "Fail"})
                  </div>
                </div>
              </>
            )}
            {tab === "usp" && uspRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">USP Resolution (Rs)</div>
                  <div data-testid="hplc-rs" className="text-regular-strong text-primary">
                    {uspRes.resolution.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Selectivity (α)</div>
                  <div data-testid="hplc-alpha" className="text-regular-strong text-primary">
                    {uspRes.selectivityAlpha.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Plates (N tangent)</div>
                  <div data-testid="hplc-n" className="text-regular-strong text-primary">
                    {Math.round(uspRes.platesTangent)}
                  </div>
                </div>
              </>
            )}
            {tab === "dwell" && dwellRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Void Vol (Vm)</div>
                  <div data-testid="hplc-vm" className="text-regular-strong text-primary">
                    {dwellRes.voidVolMl.toFixed(3)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Dwell Time (tD)</div>
                  <div data-testid="hplc-td" className="text-regular-strong text-primary">
                    {dwellRes.dwellTimeMin.toFixed(3)} min
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">VD / Vm Ratio</div>
                  <div data-testid="hplc-ratio" className="text-regular-strong text-primary">
                    {dwellRes.dwellToVoidRatio.toFixed(2)}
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
