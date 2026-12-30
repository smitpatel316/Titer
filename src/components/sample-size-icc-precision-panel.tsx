// Bonett ICC Sample Size & Power Panel (Roadmap S2-274).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSampleSizeIccPrecision, parseStrictFinite } from "../stats/column/sample-size-icc-precision";

export function SampleSizeIccPrecisionPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [icc, setIcc] = useState("0.8");
  const [k, setK] = useState("3");
  const [width, setWidth] = useState("0.2");
  const [icc0, setIcc0] = useState("0.5");
  const result = useMemo(() => {
    const r = parseStrictFinite(icc); const kr = parseStrictFinite(k);
    const w = parseStrictFinite(width); const r0 = parseStrictFinite(icc0);
    return r === null || kr === null || w === null || r0 === null
      ? { ok: false as const, error: "All ICC planning inputs must be finite." }
      : computeSampleSizeIccPrecision({ iccTarget: r, kRaters: kr, ciWidth: w, iccNull: r0 });
  }, [icc, k, width, icc0]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Target ICC / Raters k</span><div className="flex gap-1"><input data-testid="icc-target" value={icc} onChange={(e) => setIcc(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={k} onChange={(e) => setK(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
        <label className="flex flex-col gap-1 text-secondary"><span>CI width w / Null ICC₀</span><div className="flex gap-1"><input value={width} onChange={(e) => setWidth(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={icc0} onChange={(e) => setIcc0(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="icc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="icc-output">
            n={result.nRequired} subjects | Power={result.powerVsNullPct.toFixed(1)}%
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="icc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
