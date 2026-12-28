// Mantel Matrix Correlation Test Panel (Roadmap S2-125).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { parseMatrixText, runMantelTest } from "../stats/multiple/mantel-matrix-test";

const DEFAULT_A = [
  "0, 1.0, 2.5, 4.0, 5.5",
  "1.0, 0, 1.8, 3.2, 4.8",
  "2.5, 1.8, 0, 1.6, 3.1",
  "4.0, 3.2, 1.6, 0, 1.7",
  "5.5, 4.8, 3.1, 1.7, 0",
].join("\n");

const DEFAULT_B = [
  "0, 1.2, 2.3, 4.1, 5.2",
  "1.2, 0, 1.6, 3.5, 4.5",
  "2.3, 1.6, 0, 1.9, 3.0",
  "4.1, 3.5, 1.9, 0, 1.4",
  "5.2, 4.5, 3.0, 1.4, 0",
].join("\n");

export function MantelMatrixPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [textA, setTextA] = useState(DEFAULT_A);
  const [textB, setTextB] = useState(DEFAULT_B);

  const result = useMemo(() => {
    const a = parseMatrixText(textA);
    if (!a.ok) return a;
    const b = parseMatrixText(textB);
    if (!b.ok) return b;
    return runMantelTest(a.matrix, b.matrix);
  }, [textA, textB]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Mantel Matrix Correlation Test
        </h2>
        {result.ok && (
          <span className="text-secondary">
            k = {result.k} ({result.pairs} pairs, {result.perms} perms)
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Distance Matrix A (symmetric, 0 diagonal)</span>
          <textarea
            data-testid="mantel-a"
            rows={5}
            value={textA}
            onChange={(e) => setTextA(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Distance Matrix B (symmetric, 0 diagonal)</span>
          <textarea
            data-testid="mantel-b"
            rows={5}
            value={textB}
            onChange={(e) => setTextB(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="mantel-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pearson r</div>
              <div data-testid="mantel-r" className="text-regular-strong text-primary">
                {result.rPearson.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Spearman ρ</div>
              <div data-testid="mantel-rho" className="text-regular-strong text-primary">
                {result.rSpearman.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">z-score</div>
              <div data-testid="mantel-z" className="text-regular-strong text-primary">
                {result.zScore.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Permutation p</div>
              <div data-testid="mantel-p" className="text-regular-strong text-primary">
                {result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="mantel-insert-btn"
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
