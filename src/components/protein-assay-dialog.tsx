// BCA / Bradford Protein Assay Standard Curve & Sample Interpolator Dialog (Roadmap D4-11).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeProteinAssay,
  type ProteinAssayResult,
  type ProteinFitModel,
  type ProteinStandardPoint,
  type ProteinUnknownSample,
} from "../lib/protein-assay";

const DEFAULT_STANDARDS: ProteinStandardPoint[] = [
  { concentration: 0, od: 0.08 },
  { concentration: 125, od: 0.21 },
  { concentration: 250, od: 0.34 },
  { concentration: 500, od: 0.6 },
  { concentration: 1000, od: 1.12 },
];

const DEFAULT_UNKNOWNS: ProteinUnknownSample[] = [
  { name: "Lysate A", od: 0.47, dilutionFactor: 2 },
  { name: "Lysate B", od: 1.38, dilutionFactor: 5 },
];

export function ProteinAssayDialog({
  open,
  onClose,
  standards = DEFAULT_STANDARDS,
  unknowns = DEFAULT_UNKNOWNS,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  standards?: readonly ProteinStandardPoint[];
  unknowns?: readonly ProteinUnknownSample[];
  onCreateTable?: (table: TableData, result: ProteinAssayResult) => void;
}) {
  const [model, setModel] = useState<ProteinFitModel>("linear");
  const [subtractBlank, setSubtractBlank] = useState(true);

  const result = useMemo(
    () => analyzeProteinAssay(standards, unknowns, { model, subtractBlank }),
    [standards, unknowns, model, subtractBlank],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="BCA / Bradford Protein Assay Interpolator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="pa-create-table"
            disabled={"error" in result}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Results Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1" role="tablist" aria-label="Fit model">
            {(["linear", "quadratic"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={model === m}
                data-testid={`pa-model-${m}`}
                onClick={() => setModel(m)}
                className={`rounded px-2.5 py-1 text-small-strong ${
                  model === m
                    ? "bg-accent text-on-accent"
                    : "bg-control text-secondary hover:text-primary"
                }`}
              >
                {m === "linear" ? "Linear OLS" : "Quadratic (2nd order)"}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-primary">
            <input
              type="checkbox"
              data-testid="pa-sub-blank"
              checked={subtractBlank}
              onChange={(e) => setSubtractBlank(e.target.checked)}
            />
            Subtract blank OD
          </label>
        </div>

        {"error" in result ? (
          <p data-testid="pa-error" className="text-support-red">
            {result.error}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">R²</div>
                <div data-testid="pa-r2" className="text-regular-strong text-primary">
                  {result.rSquared.toFixed(5)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Blank mean</div>
                <div data-testid="pa-blank" className="text-regular-strong text-primary">
                  {result.blankMean.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Equation</div>
                <div data-testid="pa-eq" className="truncate text-primary">
                  {result.equation}
                </div>
              </div>
            </div>

            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-separator text-secondary">
                  <th className="py-1">Sample</th>
                  <th className="py-1">Net OD</th>
                  <th className="py-1">Interp Conc</th>
                  <th className="py-1">Dilution</th>
                  <th className="py-1">Final Conc</th>
                  <th className="py-1">Flag</th>
                </tr>
              </thead>
              <tbody>
                {result.samples.map((s) => (
                  <tr
                    key={s.name}
                    data-testid={`pa-row-${s.name.replace(/\s+/g, "-")}`}
                    className="border-b border-separator/50"
                  >
                    <td className="py-1 text-primary">{s.name}</td>
                    <td className="py-1">{s.netOd.toFixed(4)}</td>
                    <td className="py-1">{s.rawConc !== null ? s.rawConc.toFixed(1) : "—"}</td>
                    <td className="py-1">{s.dilutionFactor}×</td>
                    <td className="py-1 font-medium text-primary">
                      {s.finalConc !== null ? s.finalConc.toFixed(1) : "—"}
                    </td>
                    <td className={s.flag === "ok" ? "py-1 text-accent" : "py-1 text-support-red"}>
                      {s.flag}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {result.warnings.length > 0 && (
              <ul data-testid="pa-warnings" className="list-disc pl-5 text-support-red">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
