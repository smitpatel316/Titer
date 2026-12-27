// Polynomial Regression & AICc Model Selection Panel (Roadmap S2-53).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitPolynomialModelSelect,
  type PolyModelSelectResult,
  type PolyPoint,
} from "../stats/xy/polynomial-model-select";

const JITTER = [0.1, -0.1, 0.08, -0.08, 0.1, -0.1, 0.08, -0.08, 0.1, -0.1];
const DEFAULT_POINTS = JITTER.map((j, x) => `${x}, ${(2 + 3 * x + 0.5 * x * x + j).toFixed(2)}`).join("\n");

// Strict decimal tokens only: Number() would silently accept hex ("0x10").
const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parsePoints(raw: string): PolyPoint[] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows as: x, y" };
  const pts: PolyPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== 2) return { error: `Row ${i + 1} must have 2 numbers (x, y).` };
    const x = parseDecimal(tokens[0]);
    const y = parseDecimal(tokens[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { error: `Row ${i + 1} contains a non-numeric value.` };
    }
    pts.push({ x, y });
  }
  return pts;
}

export function PolynomialModelPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: PolyModelSelectResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_POINTS);
  const [maxDegree, setMaxDegree] = useState<2 | 3 | 4>(3);

  const result = useMemo(() => {
    const pts = parsePoints(text);
    if ("error" in pts) return pts;
    return fitPolynomialModelSelect(pts, { maxDegree });
  }, [text, maxDegree]);

  const best = !("error" in result)
    ? result.models.find((m) => m.degree === result.recommendedDegree)
    : undefined;
  const deg2 = !("error" in result) ? result.models.find((m) => m.degree === 2) : undefined;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Polynomial Regression &amp; AICc Model Selection
        </h2>
        <select
          data-testid="pm-maxdeg"
          value={String(maxDegree)}
          onChange={(e) => setMaxDegree(Number(e.target.value) as 2 | 3 | 4)}
          className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
        >
          <option value="2">Up to Degree 2</option>
          <option value="3">Up to Degree 3</option>
          <option value="4">Up to Degree 4</option>
        </select>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          XY points (<code>x, y</code> per line)
        </span>
        <textarea
          data-testid="pm-input"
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
              <div className="text-secondary">Recommended</div>
              <div data-testid="pm-rec" className="text-regular-strong text-primary">
                Degree {result.recommendedDegree}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Best R²</div>
              <div data-testid="pm-r2" className="text-regular-strong text-primary">
                {best ? best.rSquared.toFixed(5) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">AICc Weight</div>
              <div data-testid="pm-weight" className="text-regular-strong text-primary">
                {best ? `${(best.akaikeWeight * 100).toFixed(1)}%` : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">F (Deg 2 vs 1)</div>
              <div data-testid="pm-f21" className="text-regular-strong text-primary">
                {deg2?.fVsPrev !== null && deg2?.fVsPrev !== undefined
                  ? Number.isFinite(deg2.fVsPrev)
                    ? deg2.fVsPrev.toFixed(1)
                    : "∞"
                  : "—"}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="pm-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Model Comparison Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
