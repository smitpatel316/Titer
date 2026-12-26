// qPCR ΔΔCt & Pfaffl Efficiency-Corrected Relative Expression Dialog (Roadmap S2-7).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeQpcrDdct,
  type QpcrResult,
  type QpcrSampleInput,
} from "../lib/qpcr-ddct";
import { parseStrictNumber } from "../lib/strict-numeric-list";
import { SampleDataBanner, workbenchTextareaCls } from "./sample-data-banner";

// Sweep 176 C1/C3: reachable from the workbench hub with no host data,
// so samples are editable paste-in text seeded from the props — or a
// labelled sample, with create-table disabled until it is edited.
const SAMPLE_TEXT = [
  "Ctrl 1, Ctrl, 24.1, 24.3 ; 18.0, 18.2",
  "Ctrl 2, Ctrl, 24.4, 24.2 ; 18.1, 18.0",
  "Treated 1, Treated, 21.2, 21.4 ; 18.1, 18.3",
  "Treated 2, Treated, 21.5, 21.3 ; 18.0, 18.2",
].join("\n");

const inputsToText = (inputs: readonly QpcrSampleInput[]): string =>
  inputs
    .map(
      (i) =>
        `${i.sample}, ${i.group}, ${i.targetCts.map((v) => v ?? "Undetermined").join(", ")} ; ${i.referenceCts
          .map((v) => v ?? "Undetermined")
          .join(", ")}`,
    )
    .join("\n");

function parseCtList(text: string): (number | null)[] | null {
  const out: (number | null)[] = [];
  for (const token of text.split(",")) {
    const t = token.trim();
    if (!t) continue;
    if (/^undetermined$/i.test(t)) {
      out.push(null);
      continue;
    }
    const v = Number(t);
    if (!Number.isFinite(v)) return null;
    out.push(v);
  }
  return out.length ? out : null;
}

function parseInputsText(text: string): { inputs: QpcrSampleInput[]; error: string | null } {
  const inputs: QpcrSampleInput[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const [left, right, ...extra] = t.split(";");
    const fields = (left ?? "").split(",").map((f) => f.trim());
    const [sample, group, ...targetTexts] = fields;
    const targetCts = parseCtList(targetTexts.join(","));
    const referenceCts = right !== undefined ? parseCtList(right) : null;
    if (!sample || !group || extra.length > 0 || !targetCts || !referenceCts) {
      return {
        inputs: [],
        error: `Sample line "${t}" is not "sample, group, target Ct[, …] ; reference Ct[, …]" (use Undetermined for no amplification).`,
      };
    }
    inputs.push({ sample, group, targetCts, referenceCts });
  }
  return { inputs, error: null };
}

export function QpcrDialog({
  open,
  onClose,
  inputs: inputsProp,
  defaultControlGroup,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  inputs?: readonly QpcrSampleInput[];
  defaultControlGroup?: string;
  onCreateTable?: (table: TableData, result: QpcrResult) => void;
}) {
  const isSample = inputsProp === undefined;
  const seedText = inputsProp ? inputsToText(inputsProp) : SAMPLE_TEXT;
  const [text, setText] = useState(seedText);
  const sampleUnedited = isSample && text === seedText;
  useEffect(() => {
    setText(seedText);
    // Content signature: an equivalent recreated prop must not clobber edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedText]);

  const parsed = useMemo(() => parseInputsText(text), [text]);
  const inputs = parsed.inputs;
  const groups = useMemo(() => [...new Set(inputs.map((i) => i.group))], [inputs]);
  const [mode, setMode] = useState<"livak" | "pfaffl">("livak");
  const [controlGroup, setControlGroup] = useState(
    defaultControlGroup ?? groups[0] ?? "",
  );
  const [eTargetText, setETargetText] = useState("2.0");
  const [eRefText, setERefText] = useState("2.0");

  // Sweep 176 C16: a reused dialog must not keep a calibrator group the
  // current samples do not have.
  useEffect(() => {
    if (groups.length > 0 && !groups.includes(controlGroup)) {
      setControlGroup(
        defaultControlGroup && groups.includes(defaultControlGroup)
          ? defaultControlGroup
          : groups[0]!,
      );
    }
  }, [groups, controlGroup, defaultControlGroup]);

  const result = useMemo(
    () =>
      parsed.error
        ? { error: parsed.error }
        : computeQpcrDdct(inputs, {
            mode,
            controlGroup,
            // Blank is invalid, never Number("") === 0 (sweep 176 C4);
            // the engine names the bad efficiency in Pfaffl mode.
            targetEfficiency: parseStrictNumber(eTargetText) ?? NaN,
            referenceEfficiency: parseStrictNumber(eRefText) ?? NaN,
          }),
    [parsed, inputs, mode, controlGroup, eTargetText, eRefText],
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
            disabled={"error" in result || sampleUnedited}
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
        {sampleUnedited && <SampleDataBanner testId="qpcr-sample-banner" />}
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">
            Samples — one per line: sample, group, target Ct[, …] ; reference Ct[, …]
          </span>
          <textarea
            data-testid="qpcr-inputs"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={workbenchTextareaCls}
          />
        </label>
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
