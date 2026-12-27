// Mann-Kendall Trend, Theil-Sen Slope & Pettitt Change-Point Panel (Roadmap S2-49).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runTrendChangePointSuite,
  type TrendChangePointResult,
  type TrendPoint,
} from "../stats/xy/trend-changepoint";

const DEFAULT_SERIES = Array.from({ length: 12 }, (_, i) => {
  const x = i + 1;
  return `${x}, ${2 * x + 5}`;
}).join("\n");

// Strict decimal tokens only: Number() would silently accept hex ("0x10").
const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parseSeries(raw: string): TrendPoint[] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows as: x, y" };
  const pts: TrendPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== 2) {
      return { error: `Row ${i + 1} must have 2 numbers (x, y).` };
    }
    const x = parseDecimal(tokens[0]);
    const y = parseDecimal(tokens[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { error: `Row ${i + 1} contains a non-numeric value.` };
    }
    pts.push({ x, y });
  }
  return pts;
}

export function TrendChangePointPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: TrendChangePointResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_SERIES);

  const result = useMemo(() => {
    const pts = parseSeries(text);
    if ("error" in pts) return pts;
    return runTrendChangePointSuite(pts);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Mann-Kendall Trend, Theil-Sen Slope &amp; Pettitt Change-Point
      </h2>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Time series (<code>x, y</code> per line)
        </span>
        <textarea
          data-testid="tc-input"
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
              <div className="text-secondary">Theil-Sen Slope</div>
              <div data-testid="tc-slope" className="text-regular-strong text-primary">
                {result.senSlope.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Kendall τ</div>
              <div data-testid="tc-tau" className="text-regular-strong text-primary">
                {result.kendallTau.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Trend</div>
              <div data-testid="tc-dir" className="text-regular-strong text-primary">
                {result.trendDirection}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Change-Point X</div>
              <div data-testid="tc-cp" className="text-regular-strong text-primary">
                {result.changePointX}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              95% Slope CI: [{result.senCiLow.toFixed(3)}, {result.senCiHigh.toFixed(3)}] · Pettitt p ={" "}
              {result.pettittP.toFixed(4)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="tc-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Trend Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
