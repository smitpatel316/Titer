// ELISA 4PL Standard-Curve Fit, Recovery QC & Unknown Interpolation dialog (Roadmap S2-8).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitAndInterpolateElisa4pl,
  type ElisaCurveResult,
  type ElisaStandardPoint,
  type ElisaUnknownInput,
  type ElisaUnknownStatus,
} from "../lib/elisa-standard-curve";

const STATUS_BADGE: Record<ElisaUnknownStatus, { label: string; cls: string }> = {
  "in-range": { label: "In range", cls: "bg-accent/15 text-accent" },
  "below-lloq": { label: "< LLOQ", cls: "bg-control text-secondary" },
  "above-uloq": { label: "> ULOQ", cls: "bg-support-red/15 text-support-red" },
  "out-of-asymptote": { label: "Out of range", cls: "bg-support-red/15 text-support-red" },
  "no-valid-range": { label: "No valid range", cls: "bg-support-red/15 text-support-red" },
};

export function ElisaCurveDialog({
  open,
  onClose,
  standards,
  unknowns = [],
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  standards: readonly ElisaStandardPoint[];
  unknowns?: readonly ElisaUnknownInput[];
  onCreateTable?: (table: TableData, result: ElisaCurveResult) => void;
}) {
  const [dilutionOverride, setDilutionOverride] = useState("");

  const effectiveUnknowns = useMemo(() => {
    const parsed = Number(dilutionOverride);
    const hasOverride = dilutionOverride.trim() !== "" && Number.isFinite(parsed) && parsed > 0;
    return unknowns.map((u) => ({
      ...u,
      dilutionFactor: hasOverride ? parsed : u.dilutionFactor ?? 1,
    }));
  }, [unknowns, dilutionOverride]);

  const result = useMemo(
    () => fitAndInterpolateElisa4pl(standards, effectiveUnknowns),
    [standards, effectiveUnknowns],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ELISA 4PL Standard Curve & Interpolation"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="elisa-create-table"
            disabled={"error" in result}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Concentration Table
          </Button>
        ) : undefined
      }
    >
      {"error" in result ? (
        <div
          role="alert"
          data-testid="elisa-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-5">
            <div>
              <div className="text-secondary">R²</div>
              <div data-testid="elisa-r2" className="font-mono text-primary">
                {result.rSquared.toFixed(5)}
              </div>
            </div>
            <div>
              <div className="text-secondary">EC50 (c)</div>
              <div className="font-mono text-primary">{result.params.c.toFixed(3)}</div>
            </div>
            <div>
              <div className="text-secondary">Hill slope (b)</div>
              <div className="font-mono text-primary">{result.params.b.toFixed(3)}</div>
            </div>
            <div>
              <div className="text-secondary">LLOQ</div>
              <div data-testid="elisa-lloq" className="font-mono text-primary">
                {result.lloq ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-secondary">ULOQ</div>
              <div data-testid="elisa-uloq" className="font-mono text-primary">
                {result.uloq ?? "—"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 text-small">
            <label className="flex items-center gap-2 text-secondary">
              <span>Dilution override</span>
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="Per sample"
                data-testid="elisa-dilution-override"
                className="w-28"
                value={dilutionOverride}
                onChange={(e) => setDilutionOverride(e.target.value)}
              />
            </label>
          </div>

          <div className="overflow-x-auto rounded-md border border-separator">
            <table className="w-full border-collapse text-left text-small">
              <thead className="bg-control text-secondary">
                <tr>
                  <th className="px-2 py-1">Std conc</th>
                  <th className="px-2 py-1">Mean OD</th>
                  <th className="px-2 py-1">Back-calc</th>
                  <th className="px-2 py-1">Recovery %</th>
                  <th className="px-2 py-1">QC</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {result.standards.map((s) => (
                  <tr key={s.concentration} className="border-t border-separator">
                    <td className="px-2 py-1 text-primary">{s.concentration}</td>
                    <td className="px-2 py-1 text-primary">{s.meanSignal.toFixed(3)}</td>
                    <td className="px-2 py-1 text-primary">
                      {s.backCalcConc !== null ? s.backCalcConc.toFixed(3) : "—"}
                    </td>
                    <td className="px-2 py-1 text-primary">
                      {s.recoveryPct !== null ? `${s.recoveryPct.toFixed(1)}%` : "—"}
                    </td>
                    <td className="px-2 py-1 font-sans">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-small-strong ${
                          s.pass ? "bg-control text-primary" : "bg-support-red/15 text-support-red"
                        }`}
                      >
                        {s.pass ? "Pass" : "Fail"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {result.unknowns.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-separator">
              <table className="w-full border-collapse text-left text-small">
                <thead className="bg-control text-secondary">
                  <tr>
                    <th className="px-2 py-1">Sample</th>
                    <th className="px-2 py-1">Group</th>
                    <th className="px-2 py-1">Mean OD</th>
                    <th className="px-2 py-1">Conc (diluted)</th>
                    <th className="px-2 py-1">Status</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {result.unknowns.map((u) => {
                    const meta = STATUS_BADGE[u.status];
                    return (
                      <tr
                        key={u.sample}
                        data-testid={`elisa-unknown-${u.sample}`}
                        className="border-t border-separator"
                      >
                        <td className="px-2 py-1 font-sans text-primary">{u.sample}</td>
                        <td className="px-2 py-1 font-sans text-secondary">{u.group}</td>
                        <td className="px-2 py-1 text-primary">{u.meanSignal.toFixed(3)}</td>
                        <td className="px-2 py-1 text-primary">
                          {u.dilutedConc !== null ? u.dilutedConc.toFixed(2) : "—"}
                        </td>
                        <td className="px-2 py-1 font-sans">
                          <span className={`inline-block rounded px-1.5 py-0.5 text-small-strong ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
