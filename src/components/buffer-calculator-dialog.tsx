// Henderson-Hasselbalch Buffer & Molarity Recipe Calculator Dialog (Roadmap D4-10).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  BUFFER_PRESETS,
  computeBufferRecipe,
  type BufferRecipeResult,
} from "../lib/buffer-calculator";

export function BufferCalculatorDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData, result: BufferRecipeResult) => void;
}) {
  const [presetId, setPresetId] = useState("tris");
  const [targetPh, setTargetPh] = useState("7.5");
  const [volumeMl, setVolumeMl] = useState("500");
  const [concentrationMm, setConcentrationMm] = useState("50");

  const result = useMemo(
    () =>
      computeBufferRecipe({
        presetId,
        targetPh: Number(targetPh),
        volumeMl: Number(volumeMl),
        concentrationMm: Number(concentrationMm),
      }),
    [presetId, targetPh, volumeMl, concentrationMm],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Buffer Recipe Calculator (Henderson-Hasselbalch)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="buf-create-table"
            disabled={"error" in result}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Recipe Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Buffer system</span>
            <select
              data-testid="buf-preset"
              value={presetId}
              onChange={(e) => {
                const next = BUFFER_PRESETS.find((p) => p.id === e.target.value);
                setPresetId(e.target.value);
                if (next) setTargetPh(String(next.defaultPh));
              }}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            >
              {BUFFER_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Target pH</span>
            <input
              data-testid="buf-ph"
              type="number"
              step="0.1"
              min="0"
              max="14"
              value={targetPh}
              onChange={(e) => setTargetPh(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Volume (mL)</span>
            <input
              data-testid="buf-vol"
              type="number"
              step="10"
              min="1"
              value={volumeMl}
              onChange={(e) => setVolumeMl(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Total conc. (mM)</span>
            <input
              data-testid="buf-conc"
              type="number"
              step="5"
              min="1"
              value={concentrationMm}
              onChange={(e) => setConcentrationMm(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
        </div>

        {"error" in result ? (
          <p data-testid="buf-error" className="text-support-red">
            {result.error}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">pKa</div>
                <div data-testid="buf-pka" className="text-regular-strong text-primary">
                  {result.preset.pKa.toFixed(2)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">[A⁻] / [HA] ratio</div>
                <div data-testid="buf-ratio" className="text-regular-strong text-primary">
                  {result.ratioBaseToAcid.toFixed(3)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Ionic strength</div>
                <div data-testid="buf-ionic" className="text-regular-strong text-primary">
                  {result.ionicStrengthMm.toFixed(1)} mM
                </div>
              </div>
            </div>

            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-separator text-secondary">
                  <th className="py-1">Component</th>
                  <th className="py-1">Role</th>
                  <th className="py-1">Conc (mM)</th>
                  <th className="py-1">MW (g/mol)</th>
                  <th className="py-1">Mass (g)</th>
                </tr>
              </thead>
              <tbody>
                <tr data-testid="buf-row-acid" className="border-b border-separator/50">
                  <td className="py-1 text-primary">{result.preset.acidName}</td>
                  <td className="py-1 text-secondary">Acid (HA)</td>
                  <td className="py-1">{result.acidMm.toFixed(2)}</td>
                  <td className="py-1">{result.preset.acidMw.toFixed(2)}</td>
                  <td className="py-1 font-medium text-primary">{result.acidMassG.toFixed(4)}</td>
                </tr>
                <tr data-testid="buf-row-base">
                  <td className="py-1 text-primary">{result.preset.baseName}</td>
                  <td className="py-1 text-secondary">Conjugate base (A⁻)</td>
                  <td className="py-1">{result.baseMm.toFixed(2)}</td>
                  <td className="py-1">{result.preset.baseMw.toFixed(2)}</td>
                  <td className="py-1 font-medium text-primary">{result.baseMassG.toFixed(4)}</td>
                </tr>
              </tbody>
            </table>

            {result.warnings.length > 0 && (
              <ul data-testid="buf-warnings" className="list-disc pl-5 text-support-red">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            <p className="text-secondary">{result.preset.note}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}
