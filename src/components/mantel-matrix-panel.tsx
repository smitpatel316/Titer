// Mantel Matrix Correlation Panel (Roadmap S2-125).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMantelTest,
  parseMatrixText,
  parseStrictFinite,
} from "../stats/multiple/mantel-matrix-test";

const DEFAULT_A = [
  "0, 1, 4, 5, 9",
  "1, 0, 3, 4, 8",
  "4, 3, 0, 1, 5",
  "5, 4, 1, 0, 4",
  "9, 8, 5, 4, 0",
].join("\n");
const DEFAULT_B = [
  "0, 2, 5, 6, 10",
  "2, 0, 4, 5, 9",
  "5, 4, 0, 2, 6",
  "6, 5, 2, 0, 5",
  "10, 9, 6, 5, 0",
].join("\n");

export function MantelMatrixPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [textA, setTextA] = useState(DEFAULT_A);
  const [textB, setTextB] = useState(DEFAULT_B);
  const [method, setMethod] = useState<"pearson" | "spearman">("pearson");
  const [permText, setPermText] = useState("999");

  const result = useMemo(() => {
    const permutations = parseStrictFinite(permText);
    if (permutations === null)
      return { ok: false as const, error: "Permutations must be an integer between 99 and 99999." };
    const a = parseMatrixText(textA);
    if (!a.ok) return { ok: false as const, error: `Matrix A: ${a.error}` };
    const b = parseMatrixText(textB);
    if (!b.ok) return { ok: false as const, error: `Matrix B: ${b.error}` };
    return computeMantelTest(a.matrix, b.matrix, { method, permutations });
  }, [textA, textB, method, permText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Mantel Matrix Correlation Test</h2>
        {result.ok && <span className="text-secondary">{result.n} objects · {result.pairs} pairs</span>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Matrix A (one row per line)</span>
          <textarea data-testid="mantel-a-input" rows={5} value={textA} onChange={(e) => setTextA(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Matrix B (same size, symmetric)</span>
          <textarea data-testid="mantel-b-input" rows={5} value={textB} onChange={(e) => setTextB(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Method</span>
          <select data-testid="mantel-method" value={method}
            onChange={(e) => setMethod(e.target.value as "pearson" | "spearman")}
            className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="pearson">Pearson</option>
            <option value="spearman">Spearman</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Permutations (seeded)</span>
          <input data-testid="mantel-permutations" value={permText} onChange={(e) => setPermText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="mantel-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mantel r</div>
              <div data-testid="mantel-r" className="text-regular-strong text-primary">{result.r.toFixed(3)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p (greater)</div>
              <div data-testid="mantel-p" className="text-regular-strong text-primary">
                {result.pGreater < 1e-4 ? result.pGreater.toExponential(1) : result.pGreater.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p (two-sided)</div>
              <div data-testid="mantel-p2" className="text-regular-strong text-primary">
                {result.pTwoSided < 1e-4 ? result.pTwoSided.toExponential(1) : result.pTwoSided.toFixed(4)}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>{result.permutations} label permutations · seed {result.seed}</span>
            {onCreateTable && (
              <Button variant="accent" data-testid="mantel-insert-btn" onClick={() => onCreateTable(result.tableData)}>
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
