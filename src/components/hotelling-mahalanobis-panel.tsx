// Hotelling's Two-Sample T² & Mahalanobis Outlier Panel (Roadmap S2-50).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runHotellingMahalanobis,
  type HotellingResult,
} from "../stats/multiple/hotelling-mahalanobis";

const DEFAULT_A = [
  "10, 20",
  "11, 22",
  "9, 19",
  "10.5, 21",
  "9.5, 20.5",
].join("\n");

const DEFAULT_B = [
  "18, 30",
  "19, 31",
  "17, 29",
  "18.5, 32",
  "17.5, 28",
].join("\n");

// Strict decimal tokens only: Number() would silently accept hex ("0x10").
const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parseMatrix(raw: string, label: string): number[][] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: `Group ${label} is empty.` };
  const rows: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const nums = lines[i]!.split(/[\s,;]+/).filter(Boolean).map(parseDecimal);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `Group ${label} row ${i + 1} has a non-numeric value.` };
    }
    rows.push(nums);
  }
  return rows;
}

export function HotellingMahalanobisPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: HotellingResult) => void;
}) {
  const [textA, setTextA] = useState(DEFAULT_A);
  const [textB, setTextB] = useState(DEFAULT_B);

  const result = useMemo(() => {
    const a = parseMatrix(textA, "A");
    if ("error" in a) return a;
    const b = parseMatrix(textB, "B");
    if ("error" in b) return b;
    return runHotellingMahalanobis(a, b, { featureNames: ["IL-6", "TNF-α"] });
  }, [textA, textB]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Hotelling&apos;s Two-Sample T², Fisher LDA &amp; Mahalanobis Outliers
      </h2>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Group A rows (features separated by comma)</span>
          <textarea
            data-testid="hm-a"
            value={textA}
            onChange={(e) => setTextA(e.target.value)}
            rows={5}
            className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-secondary">Group B rows (features separated by comma)</span>
          <textarea
            data-testid="hm-b"
            value={textB}
            onChange={(e) => setTextB(e.target.value)}
            rows={5}
            className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
          />
        </label>
      </div>

      {"error" in result ? (
        <div role="alert" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Hotelling T²</div>
              <div data-testid="hm-t2" className="text-regular-strong text-primary">
                {result.tSquared.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">F ({result.df1}, {result.df2})</div>
              <div data-testid="hm-f" className="text-regular-strong text-primary">
                {result.f.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="hm-p" className="text-regular-strong text-primary">
                {result.pValue < 0.0001 ? result.pValue.toExponential(2) : result.pValue.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Outliers (p &lt; 0.01)</div>
              <div data-testid="hm-outliers" className="text-regular-strong text-primary">
                {result.outlierCount}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>Mahalanobis D: {result.mahalanobisD.toFixed(3)}</span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="hm-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Multivariate Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
