// qNMR Purity, Potency & Relaxation Dialog (Roadmap D4-56).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeQnmrPotency,
  computeQnmrPurity,
  computeQnmrRelaxation,
  parseStrictFinite,
} from "../lib/qnmr-purity-calc";

export function QnmrPurityDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"purity" | "potency" | "relaxation">("purity");

  const [ix, setIx] = useState("1.92");
  const [istd, setIstd] = useState("2.00");
  const [nX, setNX] = useState("1");
  const [nStd, setNStd] = useState("2");
  const [mwX, setMwX] = useState("300.0");
  const [mwStd, setMwStd] = useState("116.07");
  const [massX, setMassX] = useState("10.0");
  const [massStd, setMassStd] = useState("2.0");
  const [purityStd, setPurityStd] = useState("99.5");

  const [asIs, setAsIs] = useState("95.0");
  const [water, setWater] = useState("3.5");
  const [solvent, setSolvent] = useState("1.5");
  const [targetMg, setTargetMg] = useState("10.0");

  const [t1, setT1] = useState("3.0");
  const [tr, setTr] = useState("17.0");
  const [d1, setD1] = useState("15.0");

  const purityRes = useMemo(() => {
    const vals = [ix, istd, nX, nStd, mwX, mwStd, massX, massStd, purityStd].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All qNMR purity fields are required." };
    }
    const [vix, vistd, vnx, vnstd, vmwx, vmwstd, vmx, vmstd, vpstd] = vals as number[];
    return computeQnmrPurity({
      ix: vix,
      istd: vistd,
      nX: vnx,
      nStd: vnstd,
      mwX: vmwx,
      mwStd: vmwstd,
      massXMg: vmx,
      massStdMg: vmstd,
      purityStdPct: vpstd,
    });
  }, [ix, istd, nX, nStd, mwX, mwStd, massX, massStd, purityStd]);

  const potencyRes = useMemo(() => {
    const vals = [asIs, water, solvent, targetMg].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All potency fields are required." };
    }
    const [vasis, vwat, vsol, vtar] = vals as number[];
    return computeQnmrPotency({
      asIsPct: vasis,
      waterPct: vwat,
      solventPct: vsol,
      targetActiveMg: vtar,
    });
  }, [asIs, water, solvent, targetMg]);

  const relaxRes = useMemo(() => {
    const vals = [t1, tr, d1].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "T1, TR, and d1 are required." };
    }
    const [vt1, vtr, vd1] = vals as number[];
    return computeQnmrRelaxation({ t1Sec: vt1, trSec: vtr, d1Sec: vd1 });
  }, [t1, tr, d1]);

  const activeResult = tab === "purity" ? purityRes : tab === "potency" ? potencyRes : relaxRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="qNMR Purity, Potency & Relaxation Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="qnmr-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="qNMR calculators">
          {(
            [
              ["purity", "qNMR Purity"],
              ["potency", "Anhydrous Potency"],
              ["relaxation", "Ernst / T1 Delay"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`qnmr-tab-${id}`}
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

        {tab === "purity" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Integral I_x</span>
              <input data-testid="qnmr-ix" value={ix} onChange={(e) => setIx(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Integral I_std</span>
              <input data-testid="qnmr-istd" value={istd} onChange={(e) => setIstd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>N_x / N_std protons</span>
              <div className="flex gap-1">
                <input data-testid="qnmr-nx" value={nX} onChange={(e) => setNX(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
                <input data-testid="qnmr-nstd" value={nStd} onChange={(e) => setNStd(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
              </div>
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MW_x (g/mol)</span>
              <input data-testid="qnmr-mwx" value={mwX} onChange={(e) => setMwX(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MW_std (g/mol)</span>
              <input data-testid="qnmr-mwstd" value={mwStd} onChange={(e) => setMwStd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Std purity (%)</span>
              <input data-testid="qnmr-pstd" value={purityStd} onChange={(e) => setPurityStd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Mass_x (mg)</span>
              <input data-testid="qnmr-mx" value={massX} onChange={(e) => setMassX(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Mass_std (mg)</span>
              <input data-testid="qnmr-mstd" value={massStd} onChange={(e) => setMassStd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "potency" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>As-is purity (%)</span>
              <input data-testid="qnmr-asis" value={asIs} onChange={(e) => setAsIs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Water (%)</span>
              <input data-testid="qnmr-water" value={water} onChange={(e) => setWater(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Solvent (%)</span>
              <input data-testid="qnmr-solvent" value={solvent} onChange={(e) => setSolvent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target active (mg)</span>
              <input data-testid="qnmr-target" value={targetMg} onChange={(e) => setTargetMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "relaxation" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>T1 (s)</span>
              <input data-testid="qnmr-t1" value={t1} onChange={(e) => setT1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Repetition TR (s)</span>
              <input data-testid="qnmr-tr" value={tr} onChange={(e) => setTr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Delay d1 (s)</span>
              <input data-testid="qnmr-d1" value={d1} onChange={(e) => setD1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="qnmr-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "purity" && purityRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Purity (% w/w)</div>
                  <div data-testid="qnmr-purity" className="text-regular-strong text-primary">
                    {purityRes.purityPct.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Molar Ratio</div>
                  <div data-testid="qnmr-ratio" className="text-regular-strong text-primary">
                    {purityRes.molarRatio.toFixed(4)}
                  </div>
                </div>
              </>
            )}
            {tab === "potency" && potencyRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Anhydrous Purity</div>
                  <div data-testid="qnmr-anhydrous" className="text-regular-strong text-primary">
                    {potencyRes.anhydrousPct.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Weigh-out Mass</div>
                  <div data-testid="qnmr-weigh" className="text-regular-strong text-primary">
                    {potencyRes.weighMg.toFixed(3)} mg
                  </div>
                </div>
              </>
            )}
            {tab === "relaxation" && relaxRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Ernst Angle</div>
                  <div data-testid="qnmr-ernst" className="text-regular-strong text-primary">
                    {relaxRes.ernstDeg.toFixed(1)}°
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Recovery at d1</div>
                  <div data-testid="qnmr-rec" className="text-regular-strong text-primary">
                    {relaxRes.recoveryPct.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">5×T1 / 7×T1</div>
                  <div data-testid="qnmr-delays" className="text-regular-strong text-primary">
                    {relaxRes.delay5T1Sec.toFixed(1)} / {relaxRes.delay7T1Sec.toFixed(1)} s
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
