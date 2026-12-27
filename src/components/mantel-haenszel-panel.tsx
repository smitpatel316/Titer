// Stratified 2x2 Cochran-Mantel-Haenszel Panel (Roadmap S2-51).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  runMantelHaenszel,
  type MantelHaenszelResult,
  type Stratified2x2Stratum,
} from "../stats/contingency/mantel-haenszel";

const DEFAULT_STRATA = [
  "Site 1, 20, 10, 10, 20",
  "Site 2, 40, 20, 10, 20",
  "Site 3, 16, 8, 12, 24",
].join("\n");

// Strict decimal tokens only: Number() would silently accept hex ("0x10").
const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parseStrata(raw: string): Stratified2x2Stratum[] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows as: Stratum, a, b, c, d" };
  const strata: Stratified2x2Stratum[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[,;\t]+/).map((t) => t.trim()).filter(Boolean);
    if (tokens.length !== 5) {
      return { error: `Row ${i + 1} must have 5 fields (Stratum, a, b, c, d).` };
    }
    const nums = tokens.slice(1).map(parseDecimal);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains a non-numeric count.` };
    }
    strata.push({
      name: tokens[0]!,
      a: nums[0]!,
      b: nums[1]!,
      c: nums[2]!,
      d: nums[3]!,
    });
  }
  return strata;
}

export function MantelHaenszelPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: MantelHaenszelResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_STRATA);

  const result = useMemo(() => {
    const parsed = parseStrata(text);
    if ("error" in parsed) return parsed;
    return runMantelHaenszel(parsed);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Cochran-Mantel-Haenszel (CMH) Stratified Odds Ratio
      </h2>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          2×2 strata (<code>Stratum, a, b, c, d</code> per line)
        </span>
        <textarea
          data-testid="mh-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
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
              <div className="text-secondary">Common OR (MH)</div>
              <div data-testid="mh-or" className="text-regular-strong text-primary">
                {result.orMh.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">CMH χ² (cc)</div>
              <div data-testid="mh-chi2" className="text-regular-strong text-primary">
                {result.cmhChi2.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">CMH p-value</div>
              <div data-testid="mh-p" className="text-regular-strong text-primary">
                {result.cmhP < 0.0001 ? result.cmhP.toExponential(2) : result.cmhP.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Woolf Test</div>
              <div data-testid="mh-homog" className="text-regular-strong text-primary">
                {result.homogeneous ? "Homogeneous" : "Heterogeneous"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              95% RBG CI: [{result.orCiLow.toFixed(2)}, {result.orCiHigh.toFixed(2)}] · Woolf p ={" "}
              {result.woolfP.toFixed(4)}
              {result.crudeOr !== null ? ` · Crude OR: ${result.crudeOr.toFixed(2)}` : ""}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="mh-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Stratified Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
