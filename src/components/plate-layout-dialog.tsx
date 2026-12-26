// Interactive 96/384-Well Plate Layout & Replicate Map Designer Dialog (Roadmap D4-13).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  createPlateLayout,
  fillSerialDilutionStandards,
  plateLayoutToTableData,
  summarizePlateLayout,
  toggleEdgeExclusion,
  type PlateFormat,
  type PlateLayout,
} from "../lib/plate-layout-designer";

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

  const handleFormatChange = (next: PlateFormat) => {
    setFormat(next);
    setLayout(createPlateLayout(next, layout.excludeEdgeWells));
    setMessage("");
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
                onChange={(e) => setLayout(toggleEdgeExclusion(layout, e.target.checked))}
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

        {message && (
          <p data-testid="pl-message" className="text-secondary">
            {message}
          </p>
        )}
      </div>
    </Dialog>
  );
}
