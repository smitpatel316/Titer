// Two-Way Balanced / Unbalanced ANOVA & Interaction Suite Panel (Roadmap S2-43).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runTwoWayAnovaSuite,
  type TwoWayAnovaResult,
  type TwoWayCellInput,
} from "../stats/grouped/two-way-anova-suite";

const DEFAULT_CELLS = [
  "Control, Low, 10, 11, 12",
  "Control, High, 12, 13, 14",
  "Treated, Low, 14, 15, 16",
  "Treated, High, 24, 25, 26",
].join("\n");

function parseCells(raw: string): TwoWayCellInput[] | { error: string } {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { error: "Enter rows as: FactorA, FactorB, y1, y2, ..." };
  }
  const cells: TwoWayCellInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[,;\t]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length < 3) {
      return { error: `Row ${i + 1} needs FactorA, FactorB, and at least one numeric value.` };
    }
    const values = tokens.slice(2).map(Number);
    if (values.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains a non-numeric observation.` };
    }
    cells.push({
      factorA: tokens[0]!,
      factorB: tokens[1]!,
      values,
    });
  }
  return cells;
}

function fmtSig(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(2);
}

export function TwoWayAnovaPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: TwoWayAnovaResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_CELLS);
  const [alpha, setAlpha] = useState(0.05);
  const [factorAName, setFactorAName] = useState("Treatment");
  const [factorBName, setFactorBName] = useState("Dose");

  const result = useMemo(() => {
    const parsed = parseCells(text);
    if ("error" in parsed) return parsed;
    return runTwoWayAnovaSuite(parsed, { factorAName, factorBName, alpha });
  }, [text, alpha, factorAName, factorBName]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Two-Way ANOVA (Type III SS) &amp; Simple Main Effects</h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Factor A</span>
          <input
            data-testid="twa-factor-a"
            value={factorAName}
            onChange={(e) => setFactorAName(e.target.value)}
            className="w-24 rounded border border-separator bg-control px-2 py-0.5 text-primary"
          />
        </label>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Factor B</span>
          <input
            data-testid="twa-factor-b"
            value={factorBName}
            onChange={(e) => setFactorBName(e.target.value)}
            className="w-24 rounded border border-separator bg-control px-2 py-0.5 text-primary"
          />
        </label>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>α</span>
          <select
            data-testid="twa-alpha"
            value={String(alpha)}
            onChange={(e) => setAlpha(Number(e.target.value))}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="0.01">0.01</option>
            <option value="0.05">0.05</option>
            <option value="0.1">0.10</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Cells (<code>FactorA, FactorB, y1, y2, ...</code> per line)
        </span>
        <textarea
          data-testid="twa-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {"error" in result ? (
        <div role="alert" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">F ({result.factorAName})</div>
              <div data-testid="twa-fa" className="text-regular-strong text-primary">
                {result.factorA.f.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">F ({result.factorBName})</div>
              <div data-testid="twa-fb" className="text-regular-strong text-primary">
                {result.factorB.f.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">F (Interaction)</div>
              <div data-testid="twa-fab" className="text-regular-strong text-primary">
                {result.interaction.f.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Design</div>
              <div data-testid="twa-balanced" className="text-regular-strong text-primary">
                {result.balanced ? "Balanced" : "Unbalanced"}
              </div>
            </div>
          </div>

          <div className="rounded border border-separator p-2">
            <div className="mb-1 text-small-strong text-primary">
              Simple Effects of {result.factorBName} within {result.factorAName}
            </div>
            <ul className="flex flex-col gap-0.5 text-secondary">
              {result.simpleEffectsBWithinA.map((s) => (
                <li key={s.atFactorA}>
                  {s.atFactorA}: F({s.df}, {result.errorDf}) = {s.f.toFixed(2)}, p ={" "}
                  {s.pValue < 0.0001 ? s.pValue.toExponential(2) : s.pValue.toFixed(4)}
                  {s.significant ? " *" : ""}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded border border-separator p-2">
            <div className="mb-1 text-small-strong text-primary">
              Simple Effects of {result.factorAName} within {result.factorBName}
            </div>
            <ul className="flex flex-col gap-0.5 text-secondary">
              {result.simpleEffectsAWithinB.map((s) => (
                <li key={s.atFactorB}>
                  {s.atFactorB}: F({s.df}, {result.errorDf}) = {s.f.toFixed(2)}, p ={" "}
                  {s.pValue < 0.0001 ? s.pValue.toExponential(2) : s.pValue.toFixed(4)}
                  {s.significant ? " *" : ""}
                </li>
              ))}
            </ul>
            <div className="mb-1 mt-2 text-small-strong text-primary">Cell Summaries &amp; LS Marginal Means</div>
            <ul className="flex flex-col gap-0.5 text-secondary">
              {result.cellSummaries.map((c) => (
                <li key={`${c.factorA}-${c.factorB}`}>
                  {c.factorA} × {c.factorB}: n={c.n}, mean {fmtSig(c.mean)}, sd {fmtSig(c.sd)}
                </li>
              ))}
              {result.marginalMeans.map((m) => (
                <li key={`${m.factor}-${m.level}`}>
                  {m.factor} = {m.level}: LS mean {fmtSig(m.lsMean)} (SE {fmtSig(m.se)})
                </li>
              ))}
            </ul>
            {result.notes.map((n) => (
              <div key={n} className="mt-1 text-secondary">
                {n}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-secondary">
              {result.interactionPresent
                ? "Significant interaction detected — interpret simple main effects."
                : "No significant interaction detected."}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="twa-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create ANOVA Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
