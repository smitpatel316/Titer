// Compositional Data Analysis (CLR / Diversity / Aitchison Distance) Panel (Roadmap S2-92).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeCompositionalClr,
  parseCompositionalTable,
  parseStrictFinite,
} from "../stats/multiple/compositional-clr-suite";

const DEFAULT_CSV = [
  "Sample, Firmicutes, Bacteroidetes, Proteobacteria, Actinobacteria",
  "Ctrl1, 40, 40, 10, 10",
  "Ctrl2, 80, 80, 20, 20",
  "Drug1, 15, 60, 20, 5",
  "Drug2, 20, 55, 25, 0",
].join("\n");

export function CompositionalClrPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [pseudoText, setPseudoText] = useState("0.5");

  const result = useMemo(() => {
    const pseudocount = parseStrictFinite(pseudoText);
    if (pseudocount === null) {
      return { ok: false as const, error: "Pseudocount must be a positive number." };
    }
    const parsed = parseCompositionalTable(dataText);
    if (!parsed.ok) return parsed;
    return analyzeCompositionalClr({
      matrix: parsed.matrix,
      partNames: parsed.partNames,
      sampleNames: parsed.sampleNames,
      pseudocount,
    });
  }, [dataText, pseudoText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Compositional Data (CLR, Diversity &amp; Aitchison Distance)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Pseudocount (× smallest positive part)</span>
          <input
            data-testid="clr-pseudo-input"
            value={pseudoText}
            onChange={(e) => setPseudoText(e.target.value)}
            className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Sample counts / proportions (optional header &amp; row labels)</span>
        <textarea
          data-testid="clr-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="clr-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mean Aitchison</div>
              <div data-testid="clr-mean-dist" className="text-regular-strong text-primary">
                {result.meanAitchison.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Max Aitchison</div>
              <div data-testid="clr-max-dist" className="text-regular-strong text-primary">
                {result.maxAitchison.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Shannon (S1)</div>
              <div data-testid="clr-shannon" className="text-regular-strong text-primary">
                {result.shannon[0].toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Zeros Replaced</div>
              <div data-testid="clr-zeros" className="text-regular-strong text-primary">
                {String(result.zerosReplaced)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="clr-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
