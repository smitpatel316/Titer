// CLSI EP39 Surrogate Sample Matrix-Effect Panel (Roadmap S2-324).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp39SurrogateSample,
  parseStrictFinite,
} from "../stats/column/clsi-ep39-surrogate-sample";

export function ClsiEp39SurrogateSamplePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [nativePred, setNativePred] = useState("100");
  const [surrogate, setSurrogate] = useState("102.5");
  const [allowPct, setAllowPct] = useState("5.0");

  const result = useMemo(() => {
    const n = parseStrictFinite(nativePred);
    const s = parseStrictFinite(surrogate);
    const a = parseStrictFinite(allowPct);
    if (n === null || s === null || a === null) {
      return { ok: false as const, error: "All surrogate inputs must be finite." };
    }
    return computeClsiEp39SurrogateSample({
      nativePredicted: n,
      surrogateMeasured: s,
      allowablePctBias: a,
    });
  }, [nativePred, surrogate, allowPct]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Native Pred</span>
          <input value={nativePred} onChange={(e) => setNativePred(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Surrogate</span>
          <input value={surrogate} onChange={(e) => setSurrogate(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Allowable %</span>
          <input data-testid="ep39-allow" value={allowPct} onChange={(e) => setAllowPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep39-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep39-output">
            Bias={result.pctBias.toFixed(1)}% · {result.verdict}
          </div>
          {onCreateTable && (
            <Button data-testid="ep39-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
