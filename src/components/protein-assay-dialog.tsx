// BCA / Bradford Protein Assay Standard Curve & Sample Interpolator Dialog (Roadmap D4-11).
import { useEffect, useMemo, useState } from "react";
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
import { SampleDataBanner, workbenchTextareaCls } from "./sample-data-banner";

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

// Sweep 176 C3: standards/unknowns are editable paste-in text seeded
// from the props — or the labelled sample above, with create-table
// disabled until the sample is edited.
const standardsToText = (standards: readonly ProteinStandardPoint[]): string =>
  standards.map((s) => `${s.concentration}, ${s.od}`).join("\n");
const unknownsToText = (unknowns: readonly ProteinUnknownSample[]): string =>
  unknowns.map((u) => `${u.name}, ${u.od}, ${u.dilutionFactor ?? 1}`).join("\n");

function parseStandardsText(text: string): { standards: ProteinStandardPoint[]; error: string | null } {
  const standards: ProteinStandardPoint[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (parts.length !== 2 || parts.some((v) => !Number.isFinite(v))) {
      return { standards: [], error: `Standard line "${t}" is not "concentration, OD" with numeric values.` };
    }
    standards.push({ concentration: parts[0]!, od: parts[1]! });
  }
  return { standards, error: null };
}

function parseUnknownsText(text: string): { unknowns: ProteinUnknownSample[]; error: string | null } {
  const unknowns: ProteinUnknownSample[] = [];
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const fields = t.split(",").map((f) => f.trim());
    const od = Number(fields[fields.length - 2]);
    const dilutionFactor = Number(fields[fields.length - 1]);
    const name = fields.slice(0, -2).join(", ");
    if (!name || fields.length < 3 || !Number.isFinite(od) || !Number.isFinite(dilutionFactor) || dilutionFactor <= 0) {
      return { unknowns: [], error: `Unknown line "${t}" is not "name, OD, dilution" with a positive dilution.` };
    }
    unknowns.push({ name, od, dilutionFactor });
  }
  return { unknowns, error: null };
}

export function ProteinAssayDialog({
  open,
  onClose,
  standards: standardsProp,
  unknowns: unknownsProp,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  standards?: readonly ProteinStandardPoint[];
  unknowns?: readonly ProteinUnknownSample[];
  onCreateTable?: (table: TableData, result: ProteinAssayResult) => void;
}) {
  const isSample = standardsProp === undefined && unknownsProp === undefined;
  const seedStandards = standardsToText(standardsProp ?? DEFAULT_STANDARDS);
  const seedUnknowns = unknownsToText(unknownsProp ?? (standardsProp ? [] : DEFAULT_UNKNOWNS));
  const [standardsText, setStandardsText] = useState(seedStandards);
  const [unknownsText, setUnknownsText] = useState(seedUnknowns);
  const sampleUnedited =
    isSample && standardsText === seedStandards && unknownsText === seedUnknowns;
  const seedSignature = `${seedStandards}\u0000${seedUnknowns}`;
  useEffect(() => {
    setStandardsText(seedStandards);
    setUnknownsText(seedUnknowns);
    // Content signature: an equivalent recreated prop must not clobber edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedSignature]);

  const [model, setModel] = useState<ProteinFitModel>("linear");
  const [subtractBlank, setSubtractBlank] = useState(true);

  const parsedStandards = useMemo(() => parseStandardsText(standardsText), [standardsText]);
  const parsedUnknowns = useMemo(() => parseUnknownsText(unknownsText), [unknownsText]);
  const inputError = parsedStandards.error ?? parsedUnknowns.error;
  const result = useMemo(
    () =>
      inputError
        ? { error: inputError }
        : analyzeProteinAssay(parsedStandards.standards, parsedUnknowns.unknowns, {
            model,
            subtractBlank,
          }),
    [inputError, parsedStandards, parsedUnknowns, model, subtractBlank],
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
            disabled={"error" in result || sampleUnedited}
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
        {sampleUnedited && <SampleDataBanner testId="pa-sample-banner" />}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Standards — one per line: concentration, OD</span>
            <textarea
              data-testid="pa-standards-input"
              rows={5}
              value={standardsText}
              onChange={(e) => setStandardsText(e.target.value)}
              className={workbenchTextareaCls}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-secondary">Unknowns — one per line: name, OD, dilution</span>
            <textarea
              data-testid="pa-unknowns-input"
              rows={5}
              value={unknownsText}
              onChange={(e) => setUnknownsText(e.target.value)}
              className={workbenchTextareaCls}
            />
          </label>
        </div>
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
