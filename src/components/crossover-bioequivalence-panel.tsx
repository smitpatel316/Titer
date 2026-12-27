// 2×2 Crossover Bioequivalence Panel (Roadmap S2-101).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeCrossoverBioequivalence,
  parseCrossoverRows,
} from "../stats/grouped/crossover-bioequivalence-suite";

const DEFAULT_DATA = [
  "seq, p1, p2",
  "RT, 102.4, 105.1",
  "RT, 95.8, 92.3",
  "RT, 118.2, 121.0",
  "RT, 88.5, 90.2",
  "RT, 110.1, 107.6",
  "TR, 104.0, 101.8",
  "TR, 93.2, 95.6",
  "TR, 120.5, 118.1",
  "TR, 89.7, 88.0",
  "TR, 108.9, 110.4",
].join("\n");

export function CrossoverBioequivalencePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseCrossoverRows(text);
    if (!parsed.ok) return parsed;
    return analyzeCrossoverBioequivalence(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          2×2 Crossover Bioequivalence (ABE &amp; EMA RSABE)
        </h2>
        {result.ok && (
          <span data-testid="be-verdict" className="rounded bg-control px-2 py-0.5 text-primary">
            {result.verdict}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Sequence (RT/TR), Period 1 PK, Period 2 PK</span>
        <textarea
          data-testid="be-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="be-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GMR (Test/Ref)</div>
              <div data-testid="be-gmr" className="text-regular-strong text-primary">
                {result.gmrPct.toFixed(2)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">90% CI</div>
              <div data-testid="be-ci90" className="text-regular-strong text-primary">
                [{result.ci90LowPct.toFixed(1)}%, {result.ci90HighPct.toFixed(1)}%]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Intra-subject CV</div>
              <div data-testid="be-cv" className="text-regular-strong text-primary">
                {result.cvIntraPct.toFixed(2)}%
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              n = {result.nRT} RT + {result.nTR} TR (df = {result.df}) · Scaled limits: [
              {result.scaledLowPct.toFixed(1)}%, {result.scaledHighPct.toFixed(1)}%]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="be-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
