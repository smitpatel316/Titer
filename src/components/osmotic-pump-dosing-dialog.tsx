// Implantable Osmotic Minipump Dosing Dialog (Roadmap D4-85).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeInfusionCss,
  computeOsmoticFill,
  computePumpThermalRate,
  parseStrictFinite,
} from "../lib/osmotic-pump-dosing-calc";

export function OsmoticPumpDosingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"fill-conc" | "steady-state" | "stability">("fill-conc");

  const [dose, setDose] = useState("10");
  const [massG, setMassG] = useState("25");
  const [rate, setRate] = useState("0.25");
  const [resUl, setResUl] = useState("100");
  const [nPumps, setNPumps] = useState("10");

  const [cl, setCl] = useState("10");
  const [thalf, setThalf] = useState("4");

  const [nomT, setNomT] = useState("37");
  const [actT, setActT] = useState("39");
  const [q10, setQ10] = useState("1.35");

  const fillRes = useMemo(() => {
    const vals = [dose, massG, rate, resUl, nPumps].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All osmotic fill inputs are required." };
    }
    const [vd, vm, vr, vl, vn] = vals as number[];
    return computeOsmoticFill({
      targetDoseMgKgDay: vd, bodyMassG: vm, pumpRateUlHr: vr, reservoirUl: vl, nPumps: vn,
    });
  }, [dose, massG, rate, resUl, nPumps]);

  const cssRes = useMemo(() => {
    const vals = [dose, cl, thalf].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Dose rate, clearance, and half-life are required." };
    }
    const [vd, vc, vt] = vals as number[];
    return computeInfusionCss({ doseRateMgKgDay: vd, clearanceMlMinKg: vc, halfLifeHr: vt });
  }, [dose, cl, thalf]);

  const thRes = useMemo(() => {
    const vals = [rate, nomT, actT, q10].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Nominal rate, temperatures, and Q10 are required." };
    }
    const [vr, vn, va, vq] = vals as number[];
    return computePumpThermalRate({ nominalRateUlHr: vr, nominalTempC: vn, actualTempC: va, q10: vq });
  }, [rate, nomT, actT, q10]);

  const activeResult = tab === "fill-conc" ? fillRes : tab === "steady-state" ? cssRes : thRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Osmotic Minipump Formulation, Css & Thermal Rate"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="op-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Osmotic pump calculators">
          {(
            [
              ["fill-conc", "Fill & Volume"],
              ["steady-state", "Steady-State Css"],
              ["stability", "Thermal Shift"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`op-tab-${id}`}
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

        {tab === "fill-conc" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dose (mg/kg/d)</span>
              <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Mass (g)</span>
              <input value={massG} onChange={(e) => setMassG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Rate (µL/h)</span>
              <input value={rate} onChange={(e) => setRate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Reservoir (µL)</span>
              <input value={resUl} onChange={(e) => setResUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span># Pumps</span>
              <input data-testid="op-npumps" value={nPumps} onChange={(e) => setNPumps(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "steady-state" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dose (mg/kg/d)</span>
              <input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>CL (mL/min/kg)</span>
              <input value={cl} onChange={(e) => setCl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Half-Life (h)</span>
              <input value={thalf} onChange={(e) => setThalf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "stability" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Nom. Rate (µL/h)</span>
              <input value={rate} onChange={(e) => setRate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Nom. T (°C)</span>
              <input value={nomT} onChange={(e) => setNomT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Actual T (°C)</span>
              <input value={actT} onChange={(e) => setActT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Q₁₀ Factor</span>
              <input value={q10} onChange={(e) => setQ10(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="op-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "fill-conc" && fillRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Fill Conc.</div>
                  <div data-testid="op-conc" className="text-regular-strong text-primary">
                    {fillRes.fillConcMgMl.toFixed(1)} mg/mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Duration</div>
                  <div className="text-regular-strong text-primary">
                    {fillRes.durationDays.toFixed(1)} days
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total API</div>
                  <div className="text-regular-strong text-primary">
                    {fillRes.totalApiMg.toFixed(1)} mg
                  </div>
                </div>
              </>
            )}
            {tab === "steady-state" && cssRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Css</div>
                  <div data-testid="op-css" className="text-regular-strong text-primary">
                    {cssRes.cssNgMl.toFixed(0)} ng/mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">t₉₀%</div>
                  <div className="text-regular-strong text-primary">
                    {cssRes.t90Hr.toFixed(1)} h
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">t₉₇%</div>
                  <div className="text-regular-strong text-primary">
                    {cssRes.t97Hr.toFixed(1)} h
                  </div>
                </div>
              </>
            )}
            {tab === "stability" && thRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Adj. Rate</div>
                  <div data-testid="op-adj" className="text-regular-strong text-primary">
                    {thRes.adjustedRateUlHr.toFixed(3)} µL/h
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Shift</div>
                  <div className="text-regular-strong text-primary">
                    +{thRes.pctShift.toFixed(1)}%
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
