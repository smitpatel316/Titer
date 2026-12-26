// qPCR ΔΔCt & Pfaffl Efficiency-Corrected Relative Expression Dialog (Roadmap S2-7).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeQpcrDdct,
  type QpcrResult,
  type QpcrSampleInput,
} from "../lib/qpcr-ddct";

export function QpcrDialog({
  open,
  onClose,
  inputs,
  defaultControlGroup,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  inputs: readonly QpcrSampleInput[];
  defaultControlGroup?: string;
  onCreateTable?: (table: TableData, result: QpcrResult) => void;
}) {
  const groups = useMemo(() => [...new Set(inputs.map((i) => i.group))], [inputs]);
  const [mode, setMode] = useState<"livak" | "pfaffl">("livak");
  const [controlGroup, setControlGroup] = useState(
    defaultControlGroup ?? groups[0] ?? "",
  );
  const [eTargetText, setETargetText] = useState("2.0");
  const [eRefText, setERefText] = useState("2.0");

  const result = useMemo(
    () =>
      computeQpcrDdct(inputs, {
        mode,
        controlGroup,
        targetEfficiency: Number(eTargetText),
        referenceEfficiency: Number(eRefText),
      }),
    [inputs, mode, controlGroup, eTargetText, eRefText],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="qPCR ΔΔCt & Pfaffl Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="qpcr-create-table"
            disabled={"error" in result}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Fold-Change Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <div className="flex gap-1" role="tablist" aria-label="Calculation method">
            {(["livak", "pfaffl"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                data-testid={`qpcr-mode-${m}`}
                onClick={() => setMode(m)}
                className={`rounded px-2.5 py-1 text-small-strong ${
                  mode === m
                    ? "bg-accent text-on-accent"
                    : "bg-control text-secondary hover:text-primary"
                }`}
              >
                {m === "livak" ? "Livak (2^-ΔΔCt)" : "Pfaffl (Efficiency)"}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-secondary">
            <span>Calibrator group</span>
            <select
              data-testid="qpcr-control-group"
              value={controlGroup}
              onChange={(e) => setControlGroup(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-regular text-primary"
            >
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        </div>

        {mode === "pfaffl" && (
          <div className="grid grid-cols-2 gap-2 text-small">
            <label className="flex flex-col gap-1">
              <span className="text-secondary">Target efficiency (E_target)</span>
              <Input
                type="number"
                step="0.05"
                data-testid="qpcr-e-target"
                value={eTargetText}
                onChange={(e) => setETargetText(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-secondary">Reference efficiency (E_ref)</span>
              <Input
                type="number"
                step="0.05"
                data-testid="qpcr-e-ref"
                value={eRefText}
                onChange={(e) => setERefText(e.target.value)}
              />
            </label>
          </div>
        )}

        {"error" in result ? (
          <div
            role="alert"
            data-testid="qpcr-error"
            className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
          >
            {result.error}
          </div>
        ) : (
          <>
            {result.warnings.length > 0 && (
              <ul
                role="alert"
                data-testid="qpcr-warnings"
                className="list-disc rounded-md border border-support-red/40 bg-support-red/10 py-2 pr-3 pl-6 text-small text-support-red"
              >
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}

            <div className="overflow-x-auto rounded-md border border-separator">
              <table
                data-testid="qpcr-table"
                className="w-full border-collapse text-left text-small"
              >
                <thead className="bg-control text-secondary">
                  <tr>
                    <th className="px-2 py-1">Sample</th>
                    <th className="px-2 py-1">Group</th>
                    <th className="px-2 py-1">ΔCt</th>
                    <th className="px-2 py-1">ΔΔCt</th>
                    <th className="px-2 py-1">Fold change</th>
                    <th className="px-2 py-1">QC</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {result.samples.map((s) => (
                    <tr
                      key={s.sample}
                      data-testid={`qpcr-row-${s.sample}`}
                      className="border-t border-separator"
                    >
                      <td className="px-2 py-1 font-sans text-primary">{s.sample}</td>
                      <td className="px-2 py-1 font-sans text-secondary">{s.group}</td>
                      <td className="px-2 py-1 text-primary">{s.deltaCt.toFixed(2)}</td>
                      <td className="px-2 py-1 text-primary">{s.deltaDeltaCt.toFixed(2)}</td>
                      <td className="px-2 py-1 text-primary">{s.foldChange.toFixed(3)}</td>
                      <td className="px-2 py-1 font-sans">
                        {s.highCtFlag || s.highTechSdFlag ? (
                          <span className="inline-block rounded bg-support-red/15 px-1.5 py-0.5 text-small-strong text-support-red">
                            {s.highCtFlag && s.highTechSdFlag
                              ? "High Ct & SD"
                              : s.highCtFlag
                                ? "High Ct"
                                : "High SD"}
                          </span>
                        ) : (
                          <span className="text-secondary">OK</span>
                        )}
                      </td>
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
