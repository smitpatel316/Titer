// McGraw & Wong (1996) ICC & Repeatability (SEM / MDC95) Panel (Roadmap S2-55).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runIccRepeatability,
  type IccRepeatabilityResult,
} from "../stats/column/icc-repeatability";

// Shrout & Fleiss (1979) 6-target x 4-judge benchmark matrix
const DEFAULT_MATRIX = [
  "9, 2, 5, 8",
  "6, 1, 3, 2",
  "8, 4, 6, 8",
  "7, 1, 2, 6",
  "10, 5, 6, 9",
  "6, 2, 4, 7",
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
    const nums = lines[i]!.split(/[\s,;]+/).filter(Boolean).map(parseDecimal);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains a non-numeric value.` };
    }
    mat.push(nums);
  }
  return mat;
}

export function IccRepeatabilityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: IccRepeatabilityResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_MATRIX);

  const result = useMemo(() => {
    const mat = parseMatrix(text);
    if ("error" in mat) return mat;
    return runIccRepeatability(mat);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Intraclass Correlation (ICC 5-Model) &amp; Repeatability (SEM / MDC95)
      </h2>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">Targets (rows) × Raters / Replicates (columns)</span>
        <textarea
          data-testid="icc-input"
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
              <div className="text-secondary">ICC(C,1)</div>
              <div data-testid="icc-c1" className="text-regular-strong text-primary">
                {result.models["ICC(C,1)"].icc.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ICC(A,1)</div>
              <div data-testid="icc-a1" className="text-regular-strong text-primary">
                {result.models["ICC(A,1)"].icc.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ICC(C,k)</div>
              <div data-testid="icc-ck" className="text-regular-strong text-primary">
                {result.models["ICC(C,k)"].icc.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">MDC95</div>
              <div data-testid="icc-mdc" className="text-regular-strong text-primary">
                {result.mdc95.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-secondary">
            <span>
              ICC(1): {result.models["ICC(1)"].icc.toFixed(3)} · ICC(A,k):{" "}
              {result.models["ICC(A,k)"].icc.toFixed(3)} · SEM: {result.semConsistency.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="icc-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create ICC Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
