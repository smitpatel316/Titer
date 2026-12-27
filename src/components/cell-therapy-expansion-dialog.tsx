// Cell Therapy & CAR-T Expansion Dialog (Roadmap D4-45).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCarTDoseHarvest,
  computeCellExpansion,
  computeEtCoCulture,
  parseStrictFinite,
} from "../lib/cell-therapy-expansion";

export function CellTherapyExpansionDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"expansion" | "dose" | "et">("expansion");
  const [initText, setInitText] = useState("1e6");
  const [finalText, setFinalText] = useState("8e6");
  const [hoursText, setHoursText] = useState("72");

  const [viableText, setViableText] = useState("5e8");
  const [carPctText, setCarPctText] = useState("40");
  const [doseKgText, setDoseKgText] = useState("2e6");
  const [wtKgText, setWtKgText] = useState("70");

  const [tgtWellText, setTgtWellText] = useState("1e4");
  const [etText, setEtText] = useState("5");
  const [wellsText, setWellsText] = useState("12");
  const [effConcText, setEffConcText] = useState("1e6");

  const expRes = useMemo(() => {
    const initialCells = parseStrictFinite(initText);
    const finalCells = parseStrictFinite(finalText);
    const elapsedHours = parseStrictFinite(hoursText);
    if (initialCells === null || finalCells === null || elapsedHours === null) {
      return { ok: false as const, error: "Initial cells, final cells, and hours are required." };
    }
    return computeCellExpansion({ initialCells, finalCells, elapsedHours });
  }, [initText, finalText, hoursText]);

  const doseRes = useMemo(() => {
    const totalViableCells = parseStrictFinite(viableText);
    const carPositivePct = parseStrictFinite(carPctText);
    const targetCarCellsPerKg = parseStrictFinite(doseKgText);
    const patientWeightKg = parseStrictFinite(wtKgText);
    if (
      totalViableCells === null ||
      carPositivePct === null ||
      targetCarCellsPerKg === null ||
      patientWeightKg === null
    ) {
      return { ok: false as const, error: "All CAR-T harvest inputs are required." };
    }
    return computeCarTDoseHarvest({
      totalViableCells,
      carPositivePct,
      targetCarCellsPerKg,
      patientWeightKg,
    });
  }, [viableText, carPctText, doseKgText, wtKgText]);

  const etRes = useMemo(() => {
    const targetCellsPerWell = parseStrictFinite(tgtWellText);
    const etRatio = parseStrictFinite(etText);
    const wells = parseStrictFinite(wellsText);
    const effectorConcPerMl = parseStrictFinite(effConcText);
    if (
      targetCellsPerWell === null ||
      etRatio === null ||
      wells === null ||
      effectorConcPerMl === null
    ) {
      return { ok: false as const, error: "All E:T co-culture inputs are required." };
    }
    return computeEtCoCulture({ targetCellsPerWell, etRatio, wells, effectorConcPerMl });
  }, [tgtWellText, etText, wellsText, effConcText]);

  const activeResult = tab === "expansion" ? expRes : tab === "dose" ? doseRes : etRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cell Therapy & CAR-T Expansion Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ct-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cell therapy calculators">
          {(
            [
              ["expansion", "Growth & Doubling"],
              ["dose", "CAR-T Release Dose"],
              ["et", "E:T Co-Culture"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ct-tab-${id}`}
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

        {tab === "expansion" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Initial Cells</span>
              <input
                data-testid="ct-init"
                value={initText}
                onChange={(e) => setInitText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Final Cells</span>
              <input
                data-testid="ct-final"
                value={finalText}
                onChange={(e) => setFinalText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Elapsed Hours</span>
              <input
                value={hoursText}
                onChange={(e) => setHoursText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "dose" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Viable Cells</span>
              <input
                value={viableText}
                onChange={(e) => setViableText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>CAR+ (%)</span>
              <input
                value={carPctText}
                onChange={(e) => setCarPctText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (CAR+/kg)</span>
              <input
                value={doseKgText}
                onChange={(e) => setDoseKgText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Patient (kg)</span>
              <input
                value={wtKgText}
                onChange={(e) => setWtKgText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "et" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Targets / Well</span>
              <input
                value={tgtWellText}
                onChange={(e) => setTgtWellText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>E:T Ratio</span>
              <input
                value={etText}
                onChange={(e) => setEtText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Wells</span>
              <input
                value={wellsText}
                onChange={(e) => setWellsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Effector (cells/mL)</span>
              <input
                value={effConcText}
                onChange={(e) => setEffConcText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="ct-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "expansion" && expRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Population Doublings</div>
              <div data-testid="ct-pd" className="text-regular-strong text-primary">
                {expRes.populationDoublings.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Doubling Time</div>
              <div data-testid="ct-td" className="text-regular-strong text-primary">
                {expRes.doublingTimeHours.toFixed(1)} h
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Fold Expansion</div>
              <div className="text-regular-strong text-primary">
                {expRes.foldExpansion.toFixed(2)}×
              </div>
            </div>
          </div>
        ) : tab === "dose" && doseRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Doses Available</div>
              <div data-testid="ct-doses" className="text-regular-strong text-primary">
                {doseRes.dosesAvailable.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Release Status</div>
              <div className="text-regular-strong text-primary">
                {doseRes.meetsReleaseDose ? "MEETS RELEASE" : "SHORTFALL"}
              </div>
            </div>
          </div>
        ) : tab === "et" && etRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Effector Vol / Well</div>
              <div data-testid="ct-et-vol" className="text-regular-strong text-primary">
                {etRes.effectorVolPerWellUl.toFixed(1)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Effector Vol</div>
              <div className="text-regular-strong text-primary">
                {etRes.totalEffectorVolMl.toFixed(2)} mL
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
