// Repeated-Measures Nonparametric Suite Panel: Friedman, Iman-Davenport & Dunn-style z Post-Hoc (Roadmap S2-39).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runFriedmanPostHoc,
  type FriedmanAdjustment,
  type FriedmanPostHocResult,
} from "../stats/column/friedman-posthoc";

const DEFAULT_MATRIX = [
  "1, 3, 5",
  "2, 4, 6",
  "1, 2, 5",
  "2, 5, 7",
  "3, 4, 8",
  "1, 3, 6",
].join("\n");

function parseMatrix(raw: string): number[][] | { error: string } {
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "Enter subject rows separated by newlines." };
  const mat: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    const row: number[] = [];
    for (const tok of tokens) {
      const n = Number(tok);
      if (!Number.isFinite(n)) return { error: `Row ${i + 1} has invalid token "${tok}".` };
      row.push(n);
    }
    mat.push(row);
  }
  return mat;
}

export function FriedmanPostHocPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: FriedmanPostHocResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_MATRIX);
  const edited = text !== DEFAULT_MATRIX;
  const [adjustment, setAdjustment] = useState<FriedmanAdjustment>("holm");

  const result = useMemo(() => {
    const m = parseMatrix(text);
    if ("error" in m) return m;
    return runFriedmanPostHoc(m, { adjustment });
  }, [text, adjustment]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Friedman Test, Kendall&apos;s W &amp; Dunn-style z Post-Hoc
        </h2>
        <select
          data-testid="fr-adj"
          aria-label="Multiple comparison adjustment"
          value={adjustment}
          onChange={(e) => setAdjustment(e.target.value as FriedmanAdjustment)}
          className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
        >
          <option value="holm">Holm</option>
          <option value="bonferroni">Bonferroni</option>
          <option value="bh">Benjamini-Hochberg (FDR)</option>
        </select>
      </div>

      {!edited && <p data-testid="fr-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data. Export is disabled until edited."}</p>}
      <label className="flex flex-col gap-1 text-secondary">
        <span>Subjects × Conditions matrix (one subject per row)</span>
        <textarea
          data-testid="fr-matrix"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
        />
      </label>

      {"error" in result ? (
        <p role="alert" data-testid="fr-error" className="text-support-red">{result.error}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Friedman χ²</div>
              <div data-testid="fr-chi2" className="text-regular-strong text-primary">
                {result.chi2.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="fr-p" className="text-regular-strong text-primary">
                {result.pValue < 0.0001 ? "< 0.0001" : result.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Kendall&apos;s W</div>
              <div data-testid="fr-w" className="text-regular-strong text-primary">
                {result.kendallsW.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Iman-Davenport F</div>
              <div className="text-regular-strong text-primary">
                {result.imanDavenportF !== null && Number.isFinite(result.imanDavenportF) ? result.imanDavenportF.toFixed(2) : result.imanDavenportF === null ? "—" : "∞"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span data-testid="fr-summary">{result.summary}</span>
            {onCreateTable && (
              <Button size="small" variant="accent" data-testid="fr-create-table" disabled={!edited} onClick={() => onCreateTable(result.table, result)}>
                Create Post-Hoc Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
