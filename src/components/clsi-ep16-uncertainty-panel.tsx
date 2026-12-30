// CLSI EP16 Biological-Variability & Six-Sigma Panel (Roadmap S2-328).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp16Uncertainty,
  parseStrictFinite,
} from "../stats/column/clsi-ep16-uncertainty";

export function ClsiEp16UncertaintyPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [cvI, setCvI] = useState("5.0");
  const [cvG, setCvG] = useState("10.0");
  const [tea, setTea] = useState("15.0");
  const [mCv, setMCv] = useState("2.0");
  const [mBias, setMBias] = useState("1.5");

  const result = useMemo(() => {
    const i = parseStrictFinite(cvI);
    const g = parseStrictFinite(cvG);
    const t = parseStrictFinite(tea);
    const c = parseStrictFinite(mCv);
    const b = parseStrictFinite(mBias);
    if (i === null || g === null || t === null || c === null || b === null) {
      return { ok: false as const, error: "All EP16 inputs must be finite." };
    }
    return computeClsiEp16Uncertainty({
      cvI: i,
      cvG: g,
      teaPct: t,
      measuredCv: c,
      measuredBiasPct: b,
    });
  }, [cvI, cvG, tea, mCv, mBias]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>CVi (%)</span>
          <input value={cvI} onChange={(e) => setCvI(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>CVg (%)</span>
          <input value={cvG} onChange={(e) => setCvG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>TEa (%)</span>
          <input value={tea} onChange={(e) => setTea(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Measured CV (%)</span>
          <input data-testid="ep16-cv" value={mCv} onChange={(e) => setMCv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Measured Bias (%)</span>
        <input value={mBias} onChange={(e) => setMBias(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep16-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep16-output">
            σ={result.sigmaMetric.toFixed(2)} · {result.tier}
          </div>
          {onCreateTable && (
            <Button data-testid="ep16-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
