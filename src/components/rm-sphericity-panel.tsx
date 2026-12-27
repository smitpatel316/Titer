// Repeated-Measures ANOVA & Sphericity Corrections Panel (Roadmap S2-48).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runRmSphericitySuite,
  type RmSphericityAdjustment,
  type RmSphericityResult,
} from "../stats/column/rm-sphericity-suite";

const DEFAULT_MATRIX = [
  "10, 14, 20",
  "12, 15, 22",
  "11, 16, 21",
  "14, 18, 25",
  "13, 17, 24",
  "9, 13, 19",
].join("\n");

// Strict decimal tokens only: Number() would silently accept hex ("0x10").
const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parseMatrix(raw: string): number[][] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter subject rows separated by newlines." };
  const mat: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    const nums = tokens.map(parseDecimal);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains a non-numeric value.` };
    }
    mat.push(nums);
  }
  return mat;
}

export function RmSphericityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: RmSphericityResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_MATRIX);
  const [adjustment, setAdjustment] = useState<RmSphericityAdjustment>("holm");

  const result = useMemo(() => {
    const mat = parseMatrix(text);
    if ("error" in mat) return mat;
    return runRmSphericitySuite(mat, { conditionNames: ["Pre", "Mid", "Post"], adjustment });
  }, [text, adjustment]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Repeated-Measures ANOVA &amp; Sphericity (GG / HF / Mauchly)
        </h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Post-hoc</span>
          <select
            data-testid="rm-adj"
            value={adjustment}
            onChange={(e) => setAdjustment(e.target.value as RmSphericityAdjustment)}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="holm">Holm</option>
            <option value="bonferroni">Bonferroni</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">Subject rows (≥ 3 conditions per line)</span>
        <textarea
          data-testid="rm-input"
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
              <div className="text-secondary">F</div>
              <div data-testid="rm-f" className="text-regular-strong text-primary">
                {Number.isFinite(result.f) ? result.f.toFixed(2) : "∞"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GG ε</div>
              <div data-testid="rm-gg" className="text-regular-strong text-primary">
                {result.ggEpsilon.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GG p-value</div>
              <div data-testid="rm-pgg" className="text-regular-strong text-primary">
                {result.pGG < 0.0001 ? result.pGG.toExponential(2) : result.pGG.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mauchly W</div>
              <div data-testid="rm-mauchly" className="text-regular-strong text-primary">
                {result.mauchlyW !== null ? result.mauchlyW.toFixed(3) : "n ≤ k"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              HF ε: {result.hfEpsilon.toFixed(3)} · Partial η²: {result.partialEtaSq.toFixed(3)}
              {result.mauchlyP !== null ? ` · Mauchly p = ${result.mauchlyP.toFixed(4)}` : ""}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="rm-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Sphericity Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
