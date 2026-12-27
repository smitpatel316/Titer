// Standardized Path Analysis / SEM Panel (Roadmap S2-104).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitPathAnalysis,
  parsePathRows,
  type PathModelMode,
} from "../stats/multiple/path-analysis-sem";

function buildDefaultData(): string {
  let s = 42 >>> 0;
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
  const rows = ["X, M1, M2, Y"];
  for (let i = 0; i < 16; i++) {
    const x = rng() * 2;
    const m1 = 0.8 * x + rng() * 0.7;
    const m2 = 0.8 * m1 + rng() * 0.7;
    const y = 0.8 * m2 + 0.15 * x + rng() * 0.4;
    rows.push(`${x.toFixed(2)}, ${m1.toFixed(2)}, ${m2.toFixed(2)}, ${y.toFixed(2)}`);
  }
  return rows.join("\n");
}

const DEFAULT_DATA = buildDefaultData();

export function PathAnalysisPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [mode, setMode] = useState<PathModelMode>("serial");

  const result = useMemo(() => {
    const parsed = parsePathRows(text);
    if (!parsed.ok) return parsed;
    return fitPathAnalysis(parsed.matrix, mode);
  }, [text, mode]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Path Analysis / Recursive SEM (X → M₁ → M₂ → Y)
        </h2>
        <select
          data-testid="sem-mode-select"
          value={mode}
          onChange={(e) => setMode(e.target.value as PathModelMode)}
          className="rounded border border-separator bg-control px-2 py-1 text-primary"
        >
          <option value="serial">Serial Chain (df = 2)</option>
          <option value="saturated">Saturated (df = 0)</option>
        </select>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Columns: X, M1, M2, Y (n ≥ 8)</span>
        <textarea
          data-testid="sem-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="sem-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Serial Indirect</div>
              <div data-testid="sem-indirect" className="text-regular-strong text-primary">
                {result.serialIndirect.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Direct (X → Y)</div>
              <div data-testid="sem-direct" className="text-regular-strong text-primary">
                {result.directEffect.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Outcome R² (Y)</div>
              <div data-testid="sem-r2y" className="text-regular-strong text-primary">
                {(result.r2Y * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">SRMR</div>
              <div data-testid="sem-srmr" className="text-regular-strong text-primary">
                {result.srmr.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              n = {result.n} · df = {result.df} · Total effect = {result.totalEffect.toFixed(3)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="sem-insert-btn"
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
