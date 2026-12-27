// Log-Linear Poisson Rate Regression Panel (Roadmap S2-56).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitPoissonRegressionQuick,
  type PoissonRegressionResult,
  type PoissonRow,
} from "../stats/xy/poisson-regression-quick";

const DEFAULT_ROWS = [
  "0, 5, 1",
  "1, 10, 1",
  "2, 20, 1",
  "3, 40, 1",
  "4, 80, 1",
].join("\n");

// Strict decimal tokens only: Number() would silently accept hex ("0x10").
const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parseRows(raw: string): PoissonRow[] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows as: x, count[, exposure]" };
  const rows: PoissonRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 2 || tokens.length > 3) {
      return { error: `Row ${i + 1} must have 2 or 3 numbers (x, count[, exposure]).` };
    }
    const nums = tokens.map(parseDecimal);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains a non-numeric value.` };
    }
    rows.push({
      x: nums[0]!,
      count: nums[1]!,
      exposure: nums.length === 3 ? nums[2]! : 1,
    });
  }
  return rows;
}

export function PoissonRegressionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: PoissonRegressionResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);

  const result = useMemo(() => {
    const parsed = parseRows(text);
    if ("error" in parsed) return parsed;
    return fitPoissonRegressionQuick(parsed, { xLabel: "Dose" });
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Poisson Rate Regression (IRR, Exposure Offset &amp; Overdispersion)
      </h2>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Rows (<code>x, count, exposure</code> per line; exposure defaults to 1)
        </span>
        <textarea
          data-testid="pr-input"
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
              <div className="text-secondary">IRR / unit</div>
              <div data-testid="pr-irr" className="text-regular-strong text-primary">
                {result.irr.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope p-value</div>
              <div data-testid="pr-p" className="text-regular-strong text-primary">
                {result.slopeP < 0.0001 ? result.slopeP.toExponential(2) : result.slopeP.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Dispersion φ</div>
              <div data-testid="pr-disp" className="text-regular-strong text-primary">
                {result.dispersionPhi.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Overdispersed</div>
              <div data-testid="pr-od" className="text-regular-strong text-primary">
                {result.overdispersed ? "Yes" : "No"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              95% IRR CI: [{result.irrCiLow.toFixed(2)}, {result.irrCiHigh.toFixed(2)}] · AIC:{" "}
              {result.aic.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="pr-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Poisson Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
