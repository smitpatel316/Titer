// Interactive 96/384-Well Plate Layout & Replicate Map Designer Dialog (Roadmap D4-13).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  assignWellRole,
  createPlateLayout,
  fillSerialDilutionStandards,
  plateLayoutToTableData,
  summarizePlateLayout,
  toggleEdgeExclusion,
  type PlateFormat,
  type PlateLayout,
  type WellRole,
} from "../lib/plate-layout-designer";

// Sweep 176 C3: the designer now renders the well grid it claimed —
// click a well to cycle its role.
const ROLE_CYCLE: WellRole[] = ["empty", "sample", "blank", "pos-ctrl", "neg-ctrl", "standard"];
const ROLE_STYLE: Record<WellRole, string> = {
  empty: "bg-control/40 text-secondary",
  sample: "bg-accent/25 text-primary",
  blank: "bg-control text-secondary",
  "pos-ctrl": "bg-support-green/25 text-primary",
  "neg-ctrl": "bg-support-red/20 text-primary",
  standard: "bg-accent/50 text-primary",
};
const ROLE_SHORT: Record<WellRole, string> = {
  empty: "·",
  sample: "S",
  blank: "B",
  "pos-ctrl": "+",
  "neg-ctrl": "−",
  standard: "Std",
};

export function PlateLayoutDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData, layout: PlateLayout) => void;
}) {
  const [format, setFormat] = useState<PlateFormat>(96);
  const [layout, setLayout] = useState<PlateLayout>(() => createPlateLayout(96, false));
  const [message, setMessage] = useState("");

  const counts = useMemo(() => summarizePlateLayout(layout), [layout]);
  const assignedCount = layout.wells.filter((w) => !w.excluded && w.role !== "empty").length;

  const handleFormatChange = (next: PlateFormat) => {
    // Sweep 176 C3: clicking the active format used to silently reset
    // the layout; switching format with wells assigned asks first.
    if (next === format) return;
    if (
      assignedCount > 0 &&
      !window.confirm(
        `Switching to a ${next}-well plate clears the ${assignedCount} assigned well${assignedCount === 1 ? "" : "s"}. Continue?`,
      )
    ) {
      return;
    }
    setFormat(next);
    setLayout(createPlateLayout(next, layout.excludeEdgeWells));
    setMessage("");
  };

  const handleEdgeToggle = (exclude: boolean) => {
    // Sweep 179 A10: excluding edge wells clears their assignments
    // and toggling back does not restore them — confirm first, like
    // the format switch (C3).
    const assignedEdge = layout.wells.filter(
      (w) => w.isEdge && (w.role !== "empty" || w.label !== "" || w.concentration !== null),
    ).length;
    if (
      exclude &&
      assignedEdge > 0 &&
      !window.confirm(
        `Excluding edge wells clears the ${assignedEdge} assigned edge well${assignedEdge === 1 ? "" : "s"} (role, label and concentration), and turning exclusion back off does not restore them. Continue?`,
      )
    ) {
      return;
    }
    setLayout(toggleEdgeExclusion(layout, exclude));
  };

  const cycleWell = (wellId: string, role: WellRole) => {
    const next = ROLE_CYCLE[(ROLE_CYCLE.indexOf(role) + 1) % ROLE_CYCLE.length]!;
    // Clear first so a standard's concentration/replicate never rides
    // along into its next role.
    setLayout((prev) => assignWellRole(assignWellRole(prev, [wellId], "empty"), [wellId], next));
  };

  const handleFillStandards = () => {
    const res = fillSerialDilutionStandards(layout, {
      startRow: layout.excludeEdgeWells ? 1 : 0,
      startCol: layout.excludeEdgeWells ? 1 : 0,
      direction: "row",
      topConc: 1000,
      foldDilution: 2,
      steps: 8,
      replicates: 2,
    });
    if ("error" in res) {
      setMessage(res.error);
    } else {
      setLayout(res);
      setMessage("Filled 8-step 2-fold serial dilution standards (duplicate rows).");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Microplate Layout Designer (96 / 384-Well)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="pl-create-table"
            disabled={assignedCount === 0}
            onClick={() => onCreateTable(plateLayoutToTableData(layout), layout)}
          >
            Create Plate Map Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1" role="tablist" aria-label="Plate format">
            {([96, 384] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                role="tab"
                aria-selected={format === fmt}
                data-testid={`pl-format-${fmt}`}
                onClick={() => handleFormatChange(fmt)}
                className={`rounded px-2.5 py-1 text-small-strong ${
                  format === fmt
                    ? "bg-accent text-on-accent"
                    : "bg-control text-secondary hover:text-primary"
                }`}
              >
                {fmt}-well
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-primary">
              <input
                type="checkbox"
                data-testid="pl-exclude-edges"
                checked={layout.excludeEdgeWells}
                onChange={(e) => handleEdgeToggle(e.target.checked)}
              />
              Exclude edge wells
            </label>
            <Button size="small" data-testid="pl-fill-std" onClick={handleFillStandards}>
              Autofill Standards (8×2)
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Total wells</div>
            <div data-testid="pl-total" className="text-regular-strong text-primary">
              {layout.wells.length}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Standards</div>
            <div data-testid="pl-standards" className="text-regular-strong text-primary">
              {counts.standard}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Excluded edges</div>
            <div data-testid="pl-excluded" className="text-regular-strong text-primary">
              {counts.excluded}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-secondary">
            Click a well to cycle its role: sample → blank → positive control → negative control →
            standard → empty. {assignedCount} well{assignedCount === 1 ? "" : "s"} assigned.
          </p>
          <div
            data-testid="pl-grid"
            className="grid gap-0.5"
            style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))` }}
          >
            {layout.wells.map((w) => (
              <button
                key={w.id}
                type="button"
                data-testid={`pl-well-${w.id}`}
                disabled={w.excluded}
                aria-label={`${w.id}: ${w.excluded ? "excluded edge well" : w.role}`}
                title={`${w.id} — ${w.excluded ? "excluded" : w.role}${w.concentration !== null ? ` (${w.concentration})` : ""}`}
                onClick={() => cycleWell(w.id, w.role)}
                className={`rounded-sm px-0.5 py-1 text-[10px] leading-none ${
                  w.excluded ? "bg-control/20 text-tertiary line-through" : ROLE_STYLE[w.role]
                }`}
              >
                {w.excluded ? "×" : ROLE_SHORT[w.role]}
              </button>
            ))}
          </div>
        </div>

        {message && (
          <p data-testid="pl-message" className="text-secondary">
            {message}
          </p>
        )}
      </div>
    </Dialog>
  );
}
