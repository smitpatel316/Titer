// TMDD & Receptor Occupancy Dialog (Roadmap D4-43).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeReceptorOccupancy,
  computeTargetEngagementDose,
  computeTmddClearance,
  parseStrictFinite,
} from "../lib/tmdd-receptor-occupancy";

export function TmddReceptorOccupancyDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"ro" | "clearance" | "dose">("ro");
  const [drugNmText, setDrugNmText] = useState("10");
  const [targetNmText, setTargetNmText] = useState("5");
  const [kdNmText, setKdNmText] = useState("1");

  const [concNmText, setConcNmText] = useState("5");
  const [clLinText, setClLinText] = useState("3");
  const [vmaxText, setVmaxText] = useState("30");
  const [kmText, setKmText] = useState("5");

  const [roTargetText, setRoTargetText] = useState("90");
  const [clTotText, setClTotText] = useState("4");
  const [intervalText, setIntervalText] = useState("14");
  const [weightText, setWeightText] = useState("70");

  const roOut = useMemo(() => {
    const totalDrugNm = parseStrictFinite(drugNmText);
    const totalTargetNm = parseStrictFinite(targetNmText);
    const kdNm = parseStrictFinite(kdNmText);
    if (totalDrugNm === null || totalTargetNm === null || kdNm === null) {
      return { ok: false as const, error: "Drug, target, and Kd are required." };
    }
    return computeReceptorOccupancy({ totalDrugNm, totalTargetNm, kdNm });
  }, [drugNmText, targetNmText, kdNmText]);

  const clOut = useMemo(() => {
    const concNm = parseStrictFinite(concNmText);
    const clLinMlDayKg = parseStrictFinite(clLinText);
    const vmaxNmMlDayKg = parseStrictFinite(vmaxText);
    const kmNm = parseStrictFinite(kmText);
    if (concNm === null || clLinMlDayKg === null || vmaxNmMlDayKg === null || kmNm === null) {
      return { ok: false as const, error: "All TMDD clearance inputs are required." };
    }
    return computeTmddClearance({ concNm, clLinMlDayKg, vmaxNmMlDayKg, kmNm });
  }, [concNmText, clLinText, vmaxText, kmText]);

  const doseOut = useMemo(() => {
    const targetRoPct = parseStrictFinite(roTargetText);
    const kdNm = parseStrictFinite(kdNmText);
    const clTotalMlDayKg = parseStrictFinite(clTotText);
    const intervalDays = parseStrictFinite(intervalText);
    const bodyWeightKg = parseStrictFinite(weightText);
    if (
      targetRoPct === null ||
      kdNm === null ||
      clTotalMlDayKg === null ||
      intervalDays === null ||
      bodyWeightKg === null
    ) {
      return { ok: false as const, error: "All dose projection inputs are required." };
    }
    return computeTargetEngagementDose({
      targetRoPct,
      kdNm,
      clTotalMlDayKg,
      intervalDays,
      bodyWeightKg,
    });
  }, [roTargetText, kdNmText, clTotText, intervalText, weightText]);

  const activeResult = tab === "ro" ? roOut : tab === "clearance" ? clOut : doseOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="TMDD & Receptor Occupancy Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="tmdd-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="TMDD calculators">
          {(
            [
              ["ro", "Tight-Binding RO"],
              ["clearance", "TMDD Clearance"],
              ["dose", "Dose Projection"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`tmdd-tab-${id}`}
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

        {tab === "ro" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Drug (nM)</span>
              <input
                data-testid="tmdd-drug-nm"
                value={drugNmText}
                onChange={(e) => setDrugNmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Target (nM)</span>
              <input
                data-testid="tmdd-target-nm"
                value={targetNmText}
                onChange={(e) => setTargetNmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Kd (nM)</span>
              <input
                data-testid="tmdd-kd-nm"
                value={kdNmText}
                onChange={(e) => setKdNmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "clearance" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Conc (nM)</span>
              <input
                value={concNmText}
                onChange={(e) => setConcNmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>CL_lin</span>
              <input
                value={clLinText}
                onChange={(e) => setClLinText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Vmax</span>
              <input
                value={vmaxText}
                onChange={(e) => setVmaxText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Km (nM)</span>
              <input
                value={kmText}
                onChange={(e) => setKmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "dose" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target RO (%)</span>
              <input
                data-testid="tmdd-ro-target"
                value={roTargetText}
                onChange={(e) => setRoTargetText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>CL_total</span>
              <input
                value={clTotText}
                onChange={(e) => setClTotText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Interval (d)</span>
              <input
                value={intervalText}
                onChange={(e) => setIntervalText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Weight (kg)</span>
              <input
                value={weightText}
                onChange={(e) => setWeightText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="tmdd-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "ro" && roOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Exact RO (Morrison)</div>
              <div data-testid="tmdd-ro" className="text-regular-strong text-primary">
                {roOut.roPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Langmuir RO (Naive)</div>
              <div data-testid="tmdd-langmuir" className="text-regular-strong text-primary">
                {roOut.langmuirRoPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Free Drug [L]</div>
              <div className="text-regular-strong text-primary">
                {roOut.freeDrugNm.toFixed(2)} nM
              </div>
            </div>
          </div>
        ) : tab === "clearance" && clOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total CL</div>
              <div data-testid="tmdd-cl-tot" className="text-regular-strong text-primary">
                {clOut.clTotal.toFixed(2)} mL/d/kg
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">TMDD Share</div>
              <div className="text-regular-strong text-primary">
                {clOut.tmddFractionPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">90% Saturation</div>
              <div className="text-regular-strong text-primary">
                {clOut.c90SaturationNm.toFixed(1)} nM
              </div>
            </div>
          </div>
        ) : tab === "dose" && doseOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">C_trough Needed</div>
              <div data-testid="tmdd-ctrough" className="text-regular-strong text-primary">
                {doseOut.requiredCtroughNm.toFixed(2)} nM
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Dose (mg/kg)</div>
              <div className="text-regular-strong text-primary">
                {doseOut.maintenanceDoseMgKg.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Flat Dose (70 kg)</div>
              <div className="text-regular-strong text-primary">
                {doseOut.flatDoseMg.toFixed(2)} mg
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
