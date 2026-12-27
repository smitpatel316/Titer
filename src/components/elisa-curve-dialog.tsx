// ELISA 4PL Standard-Curve Fit, Recovery QC & Unknown Interpolation dialog (Roadmap S2-8).
import { useEffect, useMemo, useState } from "react";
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
import { SampleDataBanner, workbenchTextareaCls } from "./sample-data-banner";

// Sweep 176 C1/C3: the dialog is reachable from the workbench hub with
// no host data, so standards/unknowns are editable paste-in text seeded
// from the props — or from a labelled sample when no props are given,
// with create-table disabled until the sample is edited.
const SAMPLE_STANDARDS_TEXT = [
  "0, 0.05, 0.06",
  "1, 0.12, 0.13",
  "5, 0.35, 0.37",
  "25, 0.95, 1.02",
  "100, 1.85, 1.92",
  "500, 2.45, 2.52",
].join("\n");
const SAMPLE_UNKNOWNS_TEXT = ["Sample A, Ctrl, 1, 0.62, 0.65", "Sample B, Treated, 10, 1.40, 1.44"].join("\n");

const standardsToText = (standards: readonly ElisaStandardPoint[]): string =>
  standards.map((s) => [s.concentration, ...s.signals].join(", ")).join("\n");
const unknownsToText = (unknowns: readonly ElisaUnknownInput[]): string =>
  unknowns
    .map((u) => [u.sample, u.group, u.dilutionFactor ?? 1, ...u.signals].join(", "))
    .join("\n");

function parseStandardsText(text: string): { standards: ElisaStandardPoint[]; error: string | null } {
  const standards: ElisaStandardPoint[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (parts.length < 2 || parts.some((v) => !Number.isFinite(v))) {
      return { standards: [], error: `Standards line "${t}" is not "concentration, signal[, signal…]" with numeric values.` };
    }
    standards.push({ concentration: parts[0]!, signals: parts.slice(1) });
  }
  return { standards, error: null };
}

function parseUnknownsText(text: string): { unknowns: ElisaUnknownInput[]; error: string | null } {
  const unknowns: ElisaUnknownInput[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const fields = t.split(",").map((f) => f.trim());
    const [sample, group, dilutionText, ...signalTexts] = fields;
    const dilution = Number(dilutionText);
    const signals = signalTexts.map(Number);
    if (
      !sample ||
      !group ||
      signalTexts.length === 0 ||
      !Number.isFinite(dilution) ||
      dilution <= 0 ||
      signals.some((v) => !Number.isFinite(v))
    ) {
      return {
        unknowns: [],
        error: `Unknowns line "${t}" is not "sample, group, dilution, signal[, signal…]" with a positive dilution and numeric signals.`,
      };
    }
    unknowns.push({ sample, group, dilutionFactor: dilution, signals });
  }
  return { unknowns, error: null };
}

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
  standards: standardsProp,
  unknowns: unknownsProp,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  standards?: readonly ElisaStandardPoint[];
  unknowns?: readonly ElisaUnknownInput[];
  onCreateTable?: (table: TableData, result: ElisaCurveResult) => void;
}) {
  const isSample = standardsProp === undefined;
  const seedStandards = standardsProp ? standardsToText(standardsProp) : SAMPLE_STANDARDS_TEXT;
  const seedUnknowns = unknownsProp
    ? unknownsToText(unknownsProp)
    : standardsProp
      ? ""
      : SAMPLE_UNKNOWNS_TEXT;
  const [standardsText, setStandardsText] = useState(seedStandards);
  const [unknownsText, setUnknownsText] = useState(seedUnknowns);
  const [dilutionOverride, setDilutionOverride] = useState("");
  const sampleUnedited = isSample && standardsText === seedStandards && unknownsText === seedUnknowns;

  // Resync when the host supplies different data (sweep 176 C16); the
  // content signature keeps an equivalent recreated array from
  // clobbering the user's edits.
  const seedSignature = `${seedStandards}\u0000${seedUnknowns}`;
  useEffect(() => {
    setStandardsText(seedStandards);
    setUnknownsText(seedUnknowns);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedSignature]);

  const parsedStandards = useMemo(() => parseStandardsText(standardsText), [standardsText]);
  const parsedUnknowns = useMemo(() => parseUnknownsText(unknownsText), [unknownsText]);

  // Sweep 176 C4: an invalid dilution override is an error, never a
  // silent fall-back to the per-sample dilution.
  const overrideText = dilutionOverride.trim();
  const overrideValue = Number(overrideText);
  const overrideInvalid =
    overrideText !== "" && (!Number.isFinite(overrideValue) || overrideValue <= 0);

  const effectiveUnknowns = useMemo(
    () =>
      parsedUnknowns.unknowns.map((u) => ({
        ...u,
        dilutionFactor: overrideText !== "" && !overrideInvalid ? overrideValue : u.dilutionFactor ?? 1,
      })),
    [parsedUnknowns, overrideText, overrideInvalid, overrideValue],
  );

  const inputError =
    parsedStandards.error ??
    parsedUnknowns.error ??
    (overrideInvalid
      ? `Dilution override "${overrideText}" is not a positive number — clear it to use each sample's own dilution.`
      : null);
  const result = useMemo(
    () =>
      inputError
        ? { error: inputError }
        : fitAndInterpolateElisa4pl(parsedStandards.standards, effectiveUnknowns),
    [inputError, parsedStandards, effectiveUnknowns],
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
            disabled={
              "error" in result ||
              sampleUnedited ||
              // Sweep 179 A6: no valid quantification range — a table
              // from a failed-QC curve would read as ordinary results.
              result.lloq === null
            }
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Concentration Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {sampleUnedited && <SampleDataBanner testId="elisa-sample-banner" />}
        <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Standards — one per line: concentration, signal[, signal…]</span>
            <textarea
              data-testid="elisa-standards-input"
              rows={5}
              value={standardsText}
              onChange={(e) => setStandardsText(e.target.value)}
              className={workbenchTextareaCls}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Unknowns — one per line: sample, group, dilution, signal[, signal…]</span>
            <textarea
              data-testid="elisa-unknowns-input"
              rows={5}
              value={unknownsText}
              onChange={(e) => setUnknownsText(e.target.value)}
              className={workbenchTextareaCls}
            />
          </label>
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
          {/* Sweep 179 A5: QC warnings were computed but never shown. */}
          {result.warnings.length > 0 && (
            <div
              role="alert"
              data-testid="elisa-warnings"
              className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
            >
              {result.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          )}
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
      </div>
    </Dialog>
  );
}
