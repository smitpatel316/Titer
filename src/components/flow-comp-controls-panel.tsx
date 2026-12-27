// Flow compensation controls panel: single-stain spillover solver
// (src/flow/comp-controls.ts) reachable from the workbench hub and,
// via the same engine, from titer_run_workbench_calculator.
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeSpilloverFromControls,
  type CompControlTube,
} from "../flow/comp-controls";

// Worked example only; replace with your single-stain controls.
const DEFAULT_JSON = JSON.stringify(
  {
    fluorochromes: ["FITC", "PE"],
    tubes: [
      { fluorochrome: "FITC", channels: { FITC: [900, 910, 920, 930, 940, 950, 960, 970, 980, 990, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1080, 1090], PE: [90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109] } },
      { fluorochrome: "PE", channels: { FITC: [45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64], PE: [900, 910, 920, 930, 940, 950, 960, 970, 980, 990, 1000, 1010, 1020, 1030, 1040, 1050, 1060, 1070, 1080, 1090] } },
    ],
  },
  null,
  2,
);

export function FlowCompControlsPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_JSON);
  const result = useMemo(() => {
    let parsed: { fluorochromes?: unknown; tubes?: unknown; unstained?: unknown; method?: unknown };
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      return { error: "Input is not valid JSON." };
    }
    if (!Array.isArray(parsed.fluorochromes) || !Array.isArray(parsed.tubes)) {
      return { error: "JSON needs fluorochromes (array) and tubes (array of single-stain controls)." };
    }
    return computeSpilloverFromControls(parsed.tubes as CompControlTube[], {
      fluorochromes: parsed.fluorochromes as string[],
      ...(parsed.unstained ? { unstained: parsed.unstained as Record<string, number[]> } : {}),
      ...(parsed.method === "ols" || parsed.method === "median" ? { method: parsed.method } : {}),
    });
  }, [text]);

  const table: TableData | null =
    "error" in result
      ? null
      : {
          columns: ["Title", ...result.spillover.fluorochromes],
          rows: result.spillover.matrix.map((row, i) => [
            result.spillover.fluorochromes[i] ?? "",
            ...row.map((v) => String(v)),
          ]),
        };

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Single-stain controls as JSON: fluorochromes + tubes (per-tube channel
          event values; worked example shown — replace with your controls)
        </span>
        <textarea
          data-testid="fcc-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {"error" in result ? (
        <div data-testid="fcc-error" className="text-secondary">{result.error}</div>
      ) : (
        <div className="flex flex-col gap-1">
          <div data-testid="fcc-matrix" className="font-mono text-primary">
            {result.spillover.matrix
              .map((row, i) => `${result.spillover.fluorochromes[i]}: ${row.map((v) => v.toFixed(4)).join(", ")}`)
              .join("\n")}
          </div>
          {result.warnings.map((w) => (
            <div key={w} className="text-secondary">{w}</div>
          ))}
          {onCreateTable && table && (
            <Button data-testid="fcc-create-table" onClick={() => onCreateTable(table)}>
              Create table
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
