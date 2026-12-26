// Interactive Serial Dilution & Plate Recipe Calculator Dialog (Roadmap D4-6).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  buildSerialDilutionRecipe,
  type SerialDilutionInput,
  type SerialDilutionRecipe,
} from "../lib/serial-dilution";

const fmtConc = (c: number) =>
  c === 0 ? "0" : c >= 1e4 || c < 1e-3 ? c.toExponential(2) : Number(c.toPrecision(4)).toString();

export function SerialDilutionDialog({
  open,
  onClose,
  initialInput,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  initialInput?: Partial<SerialDilutionInput>;
  onCreateTable?: (table: TableData, recipe: SerialDilutionRecipe) => void;
}) {
  const [topConc, setTopConc] = useState(String(initialInput?.topConcentration ?? 100));
  const [stockConc, setStockConc] = useState(String(initialInput?.stockConcentration ?? 10_000));
  const [factor, setFactor] = useState(String(initialInput?.dilutionFactor ?? 3));
  const [steps, setSteps] = useState(String(initialInput?.steps ?? 8));
  const [replicates, setReplicates] = useState(String(initialInput?.replicates ?? 3));
  const [wellVol, setWellVol] = useState(String(initialInput?.wellVolumeUl ?? 100));
  const [overage, setOverage] = useState(String(initialInput?.overagePct ?? 10));
  const [includeZero, setIncludeZero] = useState(initialInput?.includeZeroControl ?? true);
  const unit = initialInput?.unit ?? "µM";

  const result = useMemo(
    () =>
      buildSerialDilutionRecipe({
        topConcentration: Number(topConc),
        stockConcentration: Number(stockConc),
        dilutionFactor: Number(factor),
        steps: Number(steps),
        replicates: Number(replicates),
        wellVolumeUl: Number(wellVol),
        overagePct: Number(overage),
        includeZeroControl: includeZero,
        unit,
      }),
    [topConc, stockConc, factor, steps, replicates, wellVol, overage, includeZero, unit],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Serial Dilution Recipe Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="sd-create-table"
            disabled={"error" in result}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create XY Dose-Response Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2 text-small sm:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Top conc ({unit})</span>
            <Input type="number" data-testid="sd-top" value={topConc} onChange={(e) => setTopConc(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Stock conc ({unit})</span>
            <Input type="number" data-testid="sd-stock" value={stockConc} onChange={(e) => setStockConc(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Dilution factor (×)</span>
            <Input type="number" data-testid="sd-factor" value={factor} onChange={(e) => setFactor(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Steps</span>
            <Input type="number" data-testid="sd-steps" value={steps} onChange={(e) => setSteps(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Replicates</span>
            <Input type="number" data-testid="sd-reps" value={replicates} onChange={(e) => setReplicates(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Well volume (µL)</span>
            <Input type="number" data-testid="sd-well-vol" value={wellVol} onChange={(e) => setWellVol(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Overage (%)</span>
            <Input type="number" data-testid="sd-overage" value={overage} onChange={(e) => setOverage(e.target.value)} />
          </label>
          <label className="mt-5 flex items-center gap-1.5 text-primary">
            <input
              type="checkbox"
              data-testid="sd-zero"
              checked={includeZero}
              onChange={(e) => setIncludeZero(e.target.checked)}
            />
            Include vehicle (0)
          </label>
        </div>

        {"error" in result ? (
          <div
            role="alert"
            data-testid="sd-error"
            className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
          >
            {result.error}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-3 rounded-md border border-separator bg-control/50 px-3 py-2 text-small">
              <span>
                Initial stock: <strong className="font-mono">{result.initialStockUl.toFixed(2)} µL</strong>
              </span>
              <span>
                Total diluent: <strong className="font-mono">{result.totalDiluentUl.toFixed(1)} µL</strong>
              </span>
            </div>

            {result.warnings.length > 0 && (
              <ul
                role="alert"
                data-testid="sd-warnings"
                className="list-disc rounded-md border border-support-red/40 bg-support-red/10 py-2 pr-3 pl-6 text-small text-support-red"
              >
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}

            <div className="overflow-x-auto rounded-md border border-separator">
              <table data-testid="sd-table" className="w-full border-collapse text-left text-small">
                <thead className="bg-control text-secondary">
                  <tr>
                    <th className="px-2 py-1">Step</th>
                    <th className="px-2 py-1">Conc ({result.unit})</th>
                    <th className="px-2 py-1">Transfer (µL)</th>
                    <th className="px-2 py-1">Diluent (µL)</th>
                    <th className="px-2 py-1">Final prep (µL)</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {result.rows.map((r) => (
                    <tr key={r.label} data-testid={`sd-row-${r.label}`} className="border-t border-separator">
                      <td className="px-2 py-1 font-sans text-primary">{r.label}</td>
                      <td className="px-2 py-1 text-primary">{fmtConc(r.concentration)}</td>
                      <td className="px-2 py-1 text-primary">{r.transferUl.toFixed(2)}</td>
                      <td className="px-2 py-1 text-primary">{r.diluentUl.toFixed(2)}</td>
                      <td className="px-2 py-1 text-primary">{r.finalPrepUl.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
