import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRosenthalBesd, parseBesdNum } from "../stats/column/rosenthal-besd-effect";

export function RosenthalBesdEffectPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [inputType, setInputType] = useState<"pearson-r" | "cohen-d">("pearson-r");
  const [val, setVal] = useState("0.32");

  const result = useMemo(() => {
    const v = parseBesdNum(val);
    if (v === null) return { ok: false as const, error: "Effect size value must be a finite number." };
    return computeRosenthalBesd({ inputType, value: v });
  }, [inputType, val]);

  return (
    <div data-testid="rosenthal-besd-effect-panel" className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Input effect-size metric</span>
          <select aria-label="Input effect-size metric" data-testid="besd-type" value={inputType} onChange={(e) => setInputType(e.target.value as "pearson-r" | "cohen-d")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="pearson-r">Pearson r</option>
            <option value="cohen-d">Cohen d</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Effect-size value</span>
          <input aria-label="Effect-size value" data-testid="besd-val" value={val} onChange={(e) => setVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="besd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="besd-output">
            Trt={result.treatmentSuccessPct.toFixed(1)}% vs Ctrl={result.controlSuccessPct.toFixed(1)}% · RR={result.relativeRisk.toFixed(2)} · OR={result.oddsRatio.toFixed(2)} · NNT={result.impliedNnt === null ? "N/A" : result.impliedNnt.toFixed(2)}
          </div>
          {onCreateTable && <Button data-testid="besd-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
